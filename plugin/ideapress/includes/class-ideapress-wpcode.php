<?php
if (!defined('ABSPATH')) { exit; }
final class IdeaPress_WPCode {
    private static function guard($callback) {
        try {
            if(!class_exists('WPCode_Snippet') || !function_exists('wpcode')) { throw new RuntimeException('WPCode is not active.',503); }
            if(!current_user_can('wpcode_edit_snippets')) { throw new RuntimeException('WPCode editing permission required.',403); }
            return $callback();
        } catch(Throwable $e) { return new WP_Error('ideapress_wpcode',$e->getMessage(),array('status'=>in_array($e->getCode(),array(400,403,503),true)?$e->getCode():409)); }
    }
    private static function snippet($id) {
        if(get_post_type($id)!=='wpcode' || !current_user_can('edit_post',$id)) { throw new RuntimeException('Editable WPCode snippet not found.'); }
        return new WPCode_Snippet((int)$id);
    }
    private static function mutate($r,$callback) {
        $id=absint($r['id']);$key='ideapress_wpcode_lock_'.$id;$locked=false;
        if($id){$locked=add_option($key,time(),'',false);if(!$locked)return new WP_Error('ideapress_wpcode_lock','Another snippet mutation is running. Inspect its result before clearing a stale lock.',array('status'=>409));}
        try{return self::guard($callback);}finally{if($locked)delete_option($key);}
    }
    private static function state($id) {
        $s=self::snippet($id);$data=array('id'=>(int)$id,'title'=>$s->get_title(),'code'=>$s->get_code(),'code_type'=>$s->get_code_type(),'location'=>$s->get_location(),'auto_insert'=>$s->get_auto_insert(),'active'=>$s->is_active());
        $data['priority']=$s->get_priority();$data['conditional_rules_enabled']=$s->conditional_rules_enabled();$data['conditional_rules']=$s->get_conditional_rules();$data['location_extra']=$s->get_location_extra();
        $data['hash']=hash('sha256',wp_json_encode($data));$data['created_by_ideapress']=(bool)get_post_meta($id,'_ideapress_created',true);$data['last_error']=$s->get_last_error();$data['backups']=array();
        foreach(get_posts(array('post_type'=>'revision','post_status'=>'inherit','post_parent'=>$id,'posts_per_page'=>20,'meta_key'=>'_ideapress_wpcode_backup','meta_value'=>1)) as $p) { $data['backups'][]=array('id'=>$p->ID,'created'=>$p->post_date_gmt); }
        return $data;
    }
    public static function locations() {
        return self::guard(function(){ $out=array();foreach(wpcode()->auto_insert->get_types() as $type)foreach($type->get_locations() as $key=>$location){$out[$key]=$location;}return array('code_types'=>array('php','html','js','css','text'),'locations'=>$out); });
    }
    public static function listing($r) {
        return self::guard(function()use($r){$out=array();$page=max(1,(int)$r['page']);foreach(get_posts(array('post_type'=>'wpcode','post_status'=>array('publish','draft','private','pending'),'posts_per_page'=>20,'paged'=>$page,'s'=>sanitize_text_field((string)$r['search']))) as $p){$s=self::state($p->ID);unset($s['code'],$s['backups']);$out[]=$s;}return array('items'=>$out,'page'=>$page,'next_page'=>count($out)===20?$page+1:null);});
    }
    public static function read($r) { return self::guard(function()use($r){return self::state(absint($r['id']));}); }
    public static function save($r) {
        return self::mutate($r,function()use($r){
            $id=absint($r['id']);$backup=null;
            if($id){$before=self::state($id);if(!is_string($r['base_hash'])||!hash_equals($before['hash'],$r['base_hash']))throw new RuntimeException('Snippet changed; read it again.');}
            $input=$r->get_params();
            if($r['revision_id']){$revision=get_post(absint($r['revision_id']));if(!$revision||(int)$revision->post_parent!==$id||!get_post_meta($revision->ID,'_ideapress_wpcode_backup',true))throw new RuntimeException('Backup does not belong to this snippet.');$input=json_decode($revision->post_content,true,32,JSON_THROW_ON_ERROR);}
            $type=isset($input['code_type'])?$input['code_type']:'';$code=isset($input['code'])?$input['code']:'';
            if(!in_array($type,array('php','html','js','css','text'),true)||!is_string($code)||strlen($code)>500000)throw new RuntimeException('Unsupported code type or snippet size.',400);
            if($type==='php'){if(defined('WPCODE_DISABLE_PHP')&&WPCODE_DISABLE_PHP)throw new RuntimeException('PHP snippets are disabled by the host.',403);$code=preg_replace('/^\s*<\?php\s*/','',$code);token_get_all('<?php '.$code,TOKEN_PARSE);}
            $auto=empty($input['auto_insert'])?0:1;$location=isset($input['location'])?(string)$input['location']:'';
            if($auto){$locations=self::locations();if(is_wp_error($locations)||!isset($locations['locations'][$location])||!empty($locations['locations'][$location]['is_pro']))throw new RuntimeException('Select an available WPCode insertion location.');}
            if($id){$backup=wp_insert_post(wp_slash(array('post_type'=>'revision','post_parent'=>$id,'post_status'=>'inherit','post_author'=>get_current_user_id(),'post_title'=>'IdeaPress WPCode backup','post_content'=>wp_json_encode($before))),true);if(!$backup||is_wp_error($backup))throw new RuntimeException('Could not create a snippet backup.');update_metadata('post',$backup,'_ideapress_wpcode_backup',1);}
            $s=$id?self::snippet($id):new WPCode_Snippet(array());$s->title=wp_slash(sanitize_text_field((string)$input['title']));$s->code=wp_slash($code);$s->code_type=$type;$s->location=$location;$s->auto_insert=$auto;$s->active=false;
            $saved=$s->save();if(!$saved||is_wp_error($saved))throw new RuntimeException('WPCode did not save the snippet.');if(!$id)update_post_meta($saved,'_ideapress_created',1);
            return array('snippet'=>self::state($saved),'backup_revision_id'=>$backup,'notice'=>'Saved inactive. Activation requires a separate owner approval.');
        });
    }
    public static function status($r) {
        return self::mutate($r,function()use($r){
            if(!current_user_can('wpcode_activate_snippets'))throw new RuntimeException('WPCode activation permission required.',403);
            $id=absint($r['id']);$before=self::state($id);if(!is_string($r['base_hash'])||!hash_equals($before['hash'],$r['base_hash']))throw new RuntimeException('Snippet changed; read it again.');$s=self::snippet($id);
            if($r['active']===true){if($r['backup_confirmed']!==true)throw new RuntimeException('Confirm a current full backup before activation.');$s->activate();}else{$s->deactivate();}
            $state=self::state($id);if($r['active']===true&&!$state['active'])throw new RuntimeException('WPCode refused activation; inspect its error log.');return $state;
        });
    }
    public static function remove($r) {
        return self::mutate($r,function()use($r){$id=absint($r['id']);$state=self::state($id);if(!$state['created_by_ideapress']||$state['active'])throw new RuntimeException('Only inactive snippets created by IdeaPress may be trashed.');if(!is_string($r['base_hash'])||!hash_equals($state['hash'],$r['base_hash']))throw new RuntimeException('Snippet changed.');if(!wp_trash_post($id))throw new RuntimeException('Could not trash snippet.');return array('trashed'=>true,'id'=>$id);});
    }
}
