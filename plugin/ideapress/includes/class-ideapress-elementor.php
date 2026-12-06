<?php
if (!defined('ABSPATH')) { exit; }

final class IdeaPress_Elementor {
    private static function document($id) {
        $id = absint($id);
        if (!$id || !get_post($id) || !current_user_can('edit_post', $id)) { throw new RuntimeException('Editable post required.'); }
        if (!class_exists('Elementor\\Plugin')) { throw new RuntimeException('Elementor is not active.'); }
        $document = \Elementor\Plugin::$instance->documents->get($id, false);
        if (!$document || !$document->is_editable_by_current_user()) { throw new RuntimeException('Elementor document is not editable.'); }
        return $document;
    }
    private static function state($id) {
        $document = self::document($id);
        $data = array('elements'=>$document->get_elements_data(), 'settings'=>get_post_meta($id, '_elementor_page_settings', true) ?: array(), 'built_with_elementor'=>$document->is_built_with_elementor(), 'raw_content'=>get_post_field('post_content',$id,'raw'));
        return array_merge(array('post_id'=>(int)$id, 'title'=>get_the_title($id), 'status'=>get_post_status($id), 'url'=>get_permalink($id)), $data, array('hash'=>hash('sha256', wp_json_encode($data))));
    }
    private static function result($callback) {
        try { return $callback(); } catch (Throwable $e) { return new WP_Error('ideapress_elementor', $e->getMessage(), array('status'=>409)); }
    }
    public static function read($r) { return self::result(function () use ($r) { return self::state(absint($r['id'])); }); }
    public static function widgets($r) {
        return self::result(function () use ($r) {
            if (!class_exists('Elementor\\Plugin')) { throw new RuntimeException('Elementor is not active.'); }
            $out = array(); $selected = (string)$r->get_param('widget');
            foreach (\Elementor\Plugin::$instance->widgets_manager->get_widget_types() as $name=>$widget) {
                if ($selected && $selected!==$name) { continue; }
                $item = array('name'=>$name, 'title'=>$widget->get_title(), 'categories'=>$widget->get_categories());
                if ($selected) { $item['controls']=$widget->get_controls(); }
                $out[] = $item;
            }
            return array('widgets'=>$out, 'element_types'=>array_keys(\Elementor\Plugin::$instance->elements_manager->get_element_types()), 'pro_active'=>defined('ELEMENTOR_PRO_VERSION'), 'elementor_version'=>ELEMENTOR_VERSION);
        });
    }
    private static function tree($nodes, &$ids, &$count, $depth=0) {
        if (!is_array($nodes) || array_values($nodes)!==$nodes || $depth>30) { throw new RuntimeException('Elementor elements must be a list, at most 30 levels deep.'); }
        foreach ($nodes as $node) {
            if (++$count>2000 || !is_array($node) || !isset($node['id'], $node['elType']) || !preg_match('/^[a-zA-Z0-9_-]{1,64}$/D', $node['id']) || isset($ids[$node['id']])) { throw new RuntimeException('Invalid or duplicate Elementor element ID, or more than 2000 elements.'); }
            $ids[$node['id']]=true;
            if (!in_array($node['elType'], array('section','column','container','widget'), true)) { throw new RuntimeException('Unsupported Elementor element type.'); }
            if ($node['elType']!=='widget' && !\Elementor\Plugin::$instance->elements_manager->get_element_types($node['elType'])) { throw new RuntimeException('Element type is disabled in this Elementor installation: '.$node['elType']); }
            if (isset($node['settings']) && !is_array($node['settings'])) { throw new RuntimeException('Element settings must be an object.'); }
            if ($node['elType']==='widget' && (empty($node['widgetType']) || !\Elementor\Plugin::$instance->widgets_manager->get_widget_types($node['widgetType']))) { throw new RuntimeException('Unknown or inactive Elementor widget. Activate the required add-on or Pro plugin first.'); }
            self::tree(isset($node['elements']) ? $node['elements'] : array(), $ids, $count, $depth+1);
        }
    }
    private static function change(&$nodes, $id, $callback) {
        foreach ($nodes as &$node) {
            if ($node['id']===$id) { $callback($node); return true; }
            if (!empty($node['elements']) && self::change($node['elements'], $id, $callback)) { return true; }
        }
        return false;
    }
    private static function detach(&$nodes, $id, &$removed) {
        foreach ($nodes as $i=>&$node) {
            if ($node['id']===$id) { $removed=$node; unset($nodes[$i]); $nodes=array_values($nodes); return true; }
            if (!empty($node['elements']) && self::detach($node['elements'], $id, $removed)) { return true; }
        }
        return false;
    }
    private static function insert(&$nodes, $parent, $node, $index) {
        $put = function (&$children) use ($node, $index) {
            if (!is_int($index) || $index<0 || $index>count($children)) { throw new RuntimeException('Insertion index is outside the parent.'); }
            array_splice($children, $index, 0, array($node));
        };
        if ($parent===null || $parent==='') { $put($nodes); return; }
        if (!self::change($nodes, $parent, function (&$target) use ($put) {
            if ($target['elType']==='widget') {
                $widget=\Elementor\Plugin::$instance->widgets_manager->get_widget_types($target['widgetType']);
                if (empty($target['elements']) && (!$widget || !method_exists($widget,'get_default_children_elements'))) { throw new RuntimeException('This widget does not support nested elements.'); }
            }
            if (!isset($target['elements'])) { $target['elements']=array(); } $put($target['elements']);
        })) { throw new RuntimeException('Parent element not found; moving an element inside itself is refused.'); }
    }
    private static function backup($id, $state) {
        $revision = wp_insert_post(wp_slash(array('post_type'=>'revision','post_parent'=>$id,'post_status'=>'inherit','post_author'=>get_current_user_id(),'post_title'=>'IdeaPress Elementor backup','post_name'=>'ideapress-elementor-'.$id.'-'.wp_generate_password(8,false,false),'post_content'=>wp_json_encode(array('elements'=>$state['elements'],'settings'=>$state['settings'],'built_with_elementor'=>$state['built_with_elementor'],'raw_content'=>$state['raw_content'])))), true);
        if (is_wp_error($revision) || !$revision) { throw new RuntimeException('Could not create Elementor backup; nothing was saved.'); }
        update_metadata('post', $revision, '_ideapress_elementor_backup', 1);
        return $revision;
    }
    public static function backups($r) {
        return self::result(function () use ($r) {
            $id=absint($r['id']); self::document($id); $out=array();
            foreach (get_posts(array('post_type'=>'revision','post_status'=>'inherit','post_parent'=>$id,'posts_per_page'=>20,'meta_key'=>'_ideapress_elementor_backup','meta_value'=>1,'orderby'=>'ID','order'=>'DESC')) as $p) { $out[]=array('id'=>$p->ID,'created'=>$p->post_date_gmt,'author'=>$p->post_author); }
            return $out;
        });
    }
    public static function save($r) {
        return self::result(function () use ($r) {
            $id=absint($r['id']); $key='ideapress_elementor_lock_'.$id;
            if (!add_option($key, time(), '', false)) { throw new RuntimeException('Another Elementor write is running. Inspect a crashed operation before removing its lock.'); }
            try {
                $before=self::state($id);
                if (!is_string($r['base_hash']) || !hash_equals($before['hash'], $r['base_hash'])) { throw new RuntimeException('Elementor changed. Read the document again before saving.'); }
                $elements=$before['elements']; $settings=$before['settings']; $restore_data=null;
                if ($r->get_param('revision_id')) {
                    $revision=get_post(absint($r['revision_id']));
                    if (!$revision || (int)$revision->post_parent!==$id || !get_metadata('post',$revision->ID,'_ideapress_elementor_backup',true)) { throw new RuntimeException('Backup does not belong to this document.'); }
                    $data=json_decode($revision->post_content,true,128,JSON_THROW_ON_ERROR); $elements=$data['elements']; $settings=$data['settings']; $restore_data=$data;
                } elseif ($r->get_param('operations')!==null) {
                    $operations=$r['operations'];
                    if (!is_array($operations) || count($operations)<1 || count($operations)>100) { throw new RuntimeException('Use between 1 and 100 Elementor operations.'); }
                    foreach ($operations as $op) {
                        $action=isset($op['action'])?$op['action']:'';
                        if ($action==='settings') {
                            if (!isset($op['settings']) || !is_array($op['settings']) || !self::change($elements, $op['id'], function (&$node) use ($op) {
                                $node['settings']=array_replace(isset($node['settings'])?$node['settings']:array(), $op['settings']);
                                foreach (isset($op['unset'])?$op['unset']:array() as $key) { unset($node['settings'][$key]); }
                            })) { throw new RuntimeException('Element or settings not found.'); }
                        } elseif ($action==='text') {
                            if(!isset($op['key'],$op['old_text'],$op['new_text'])||!is_string($op['key'])||!is_string($op['old_text'])||$op['old_text']===''||!is_string($op['new_text'])||!self::change($elements,$op['id'],function(&$node)use($op){$value=$node['settings'][$op['key']]??null;if(!is_string($value)||substr_count($value,$op['old_text'])!==1)throw new RuntimeException('Elementor text must match exactly once.');$node['settings'][$op['key']]=str_replace($op['old_text'],$op['new_text'],$value);})){throw new RuntimeException('Element or text setting not found.');}
                        } elseif ($action==='remove' || $action==='move') {
                            $node=null; if (!self::detach($elements, $op['id'], $node)) { throw new RuntimeException('Element not found.'); }
                            if ($action==='move') { self::insert($elements, isset($op['parent_id'])?$op['parent_id']:null, $node, $op['index']); }
                        } elseif ($action==='insert') { self::insert($elements, isset($op['parent_id'])?$op['parent_id']:null, $op['element'], $op['index']); }
                        else { throw new RuntimeException('Unknown Elementor operation.'); }
                    }
                } else {
                    if ($r->get_param('elements')===null) { throw new RuntimeException('Elements are required.'); }
                    $elements=$r['elements']; if ($r->get_param('settings')!==null) { $settings=$r['settings']; }
                }
                if (!is_array($settings) || isset($settings['post_status']) || isset($settings['post_title'])) { throw new RuntimeException('Use the content tools to change publishing status or title.'); }
                if (strlen(wp_json_encode(array($elements,$settings)))>1500000) { throw new RuntimeException('Elementor document exceeds 1.5 MB.'); }
                $ids=array(); $count=0; self::tree($elements,$ids,$count);
                $revision=self::backup($id,$before); $document=self::document($id);
                $document->set_is_built_with_elementor($restore_data!==null ? (bool)$restore_data['built_with_elementor'] : true);
                $saved=$document->save(array('elements'=>$elements,'settings'=>$settings));
                if ($saved===false || is_wp_error($saved)) { throw new RuntimeException('Elementor save failed. Backup revision: '.$revision); }
                if ($restore_data!==null) { wp_update_post(wp_slash(array('ID'=>$id,'post_content'=>$restore_data['raw_content']))); }
                if (class_exists('Elementor\\Core\\Files\\CSS\\Post')) { $css=new \Elementor\Core\Files\CSS\Post($id); $css->delete(); }
                clean_post_cache($id);
                return array('saved'=>true,'backup_revision_id'=>$revision,'document'=>self::state($id));
            } finally { delete_option($key); }
        });
    }
    public static function diagnose($r) {
        return self::result(function () use ($r) {
            $state=self::state(absint($r['id'])); $issues=array(); $ids=array(); $count=0;
            try { self::tree($state['elements'],$ids,$count); } catch (Throwable $e) { $issues[]=array('kind'=>'structure','message'=>$e->getMessage()); }
            if (!$state['elements']) { $issues[]=array('kind'=>'empty_document','message'=>'No Elementor elements. This may be a regular WordPress page.'); }
            return array('post_id'=>$state['post_id'],'hash'=>$state['hash'],'element_count'=>$count,'issues'=>$issues,'pro_active'=>defined('ELEMENTOR_PRO_VERSION'));
        });
    }
}
