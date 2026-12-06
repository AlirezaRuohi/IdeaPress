<?php
if (!defined('ABSPATH')) { exit; }
final class IdeaPress_Migration {
    private static function fingerprint($s){$out=array();foreach(array('code','code_type','location','auto_insert','priority','conditional_rules_enabled','conditional_rules','location_extra') as $key)$out[$key]=$s[$key]??null;return hash('sha256',wp_json_encode($out));}
    public static function plan_item($s,$mapping=null){
        $type=$s['code_type'];$location=$s['location'];$target=null;$blockers=array();$warnings=array();$native_mapping=null;if($mapping&&$type!=='php')$blockers[]='Explicit action mapping is only supported for PHP sources.';
        if(!$s['auto_insert'])$blockers[]='Shortcode/manual execution needs an explicit page-content mapping.';
        elseif(in_array($type,array('css','js','html','text'),true)&&in_array($location,array('site_wide_header','site_wide_footer'),true))$target=$location==='site_wide_header'?'frontend_head':'frontend_footer';
        elseif($type==='php'&&in_array($location,array('frontend_only','admin_only','everywhere'),true)){
            if(!$mapping)$blockers[]='PHP requires an explicit reviewed native action hook/context mapping. Source ordering and WPCode transforms are not inferred.';
            else try{
                if(!is_array($mapping)||array_diff(array_keys($mapping),array('hook','contexts','priority','accepted_args')))throw new RuntimeException('Unknown PHP mapping fields.');
                $native=IdeaPress_Snippets::validate(array_merge($mapping,array('title'=>$s['title'],'code'=>$s['code'],'code_type'=>'php','location'=>'php_hook')));$native_mapping=array_intersect_key($native,array_flip(array('hook','contexts','priority','accepted_args')));$target='php_hook';
                $warnings[]='Explicit PHP mapping is a behavior choice, not proof of equivalence. Source snippet order is not the WordPress hook priority; test interactions with remaining WPCode snippets on staging.';
            }catch(Throwable $e){$blockers[]=$e->getMessage();}
            if(preg_match('/\bwpcode\s*\(|\bWPCode_|\$snippet\b/i',$s['code']))$blockers[]='WPCode runtime dependencies need code conversion before native import.';
        }else $blockers[]='No supported direct location mapping. Use a separately reviewed native snippet on staging.';
        if(!empty($s['conditional_rules_enabled'])||!empty($s['location_extra']))$blockers[]='Conditional rules or location extras need explicit conversion.';
        if(($s['priority']??10)<1||($s['priority']??10)>100)$blockers[]='Source priority is outside the supported range.';
        if(strpos($s['code'],'<?')!==false||in_array($type,array('html','text'),true)&&preg_match('/\[[a-z_][\w-]*(?:\s|\])/i',$s['code']))$blockers[]='Mixed PHP or embedded shortcodes require explicit conversion.';
        if($type!=='php')$warnings[]='Hook priority is preserved; equal-priority ordering and visual/AJAX behavior still need staging verification.';
        if($s['active'])$warnings[]='Source is active. Import stays inactive; stopping the source and staging verification are separate steps.';
        return array('source_id'=>$s['id'],'source_hash'=>$s['hash'],'code_type'=>$type,'source_location'=>$location,'source_active'=>$s['active'],'source_priority'=>$s['priority']??10,'native_priority'=>$native_mapping['priority']??($s['priority']??10),'native_mapping'=>$native_mapping,'native_location'=>$target,'eligible'=>!$blockers,'semantic_equivalence'=>'not_verified','automatic_cutover_allowed'=>false,'blockers'=>$blockers,'warnings'=>$warnings,'code_sha256'=>hash('sha256',$s['code']),'code_bytes'=>strlen($s['code']));
    }
    public static function plan($r){$s=IdeaPress_WPCode::read(array('id'=>absint($r['id'])));return is_wp_error($s)?$s:self::plan_item($s,$r['mapping']);}
    private static function symbols($code){
        $tokens=array_values(array_filter(token_get_all('<?php '.$code),function($t){return !is_array($t)||!in_array($t[0],array(T_WHITESPACE,T_COMMENT,T_DOC_COMMENT,T_OPEN_TAG),true);}));$definitions=array();$references=array();
        for($i=0;$i<count($tokens);$i++){$t=$tokens[$i];if(!is_array($t))continue;$next=$tokens[$i+1]??null;$previous=$tokens[$i-1]??null;
            if(in_array($t[0],array(T_FUNCTION,T_CLASS,T_INTERFACE,T_TRAIT,T_ENUM),true)&&is_array($next)&&$next[0]===T_STRING)$definitions[]=strtolower($next[1]);
            if($t[0]===T_STRING&&(($next==='('&&(!is_array($previous)||!in_array($previous[0],array(T_FUNCTION,T_CLASS,T_OBJECT_OPERATOR,T_DOUBLE_COLON,T_NULLSAFE_OBJECT_OPERATOR),true)))||is_array($previous)&&in_array($previous[0],array(T_NEW,T_EXTENDS,T_IMPLEMENTS),true)))$references[]=strtolower($t[1]);
        }
        return array('definitions'=>array_slice(array_unique($definitions),0,100),'references'=>array_slice(array_unique($references),0,100));
    }
    public static function inventory($r){
        if(!function_exists('wpcode')||!current_user_can('wpcode_edit_snippets'))return new WP_Error('ideapress_wpcode','Active WPCode and its editor capability are required.',array('status'=>403));
        $posts=get_posts(array('post_type'=>'wpcode','post_status'=>array('publish','draft','private','pending'),'posts_per_page'=>41,'orderby'=>'ID','order'=>'ASC'));$truncated=count($posts)>40;$nodes=array();$symbols=array();$defined=array();$bytes=0;
        foreach(array_slice($posts,0,40) as $post){$s=IdeaPress_WPCode::read(array('id'=>$post->ID));if(is_wp_error($s))continue;$bytes+=strlen($s['code']);if($bytes>2*1024*1024){$truncated=true;break;}$nodes[]=self::plan_item($s);if($s['code_type']==='php'){$symbols[$s['id']]=self::symbols($s['code']);foreach($symbols[$s['id']]['definitions'] as $name)$defined[$name][]=$s['id'];}}
        $edges=array();$edges_truncated=false;$conflicts=array();foreach($defined as $name=>$ids)if(count($ids)>1)$conflicts[]=array('symbol'=>$name,'snippet_ids'=>$ids);
        foreach($symbols as $from=>$data)foreach($data['references'] as $name)foreach($defined[$name]??array() as $to)if($from!==$to){if(count($edges)>=500){$edges_truncated=true;break 3;}$edges[]=array('from'=>$from,'to'=>$to,'symbol'=>$name);}
        return array('nodes'=>$nodes,'possible_dependency_edges'=>array_slice($edges,0,500),'duplicate_definitions'=>array_slice($conflicts,0,100),'truncated'=>$truncated||$edges_truncated||count($conflicts)>100,'automatic_cutover_allowed'=>false,'coverage'=>'Bounded static PHP symbol graph only. Dynamic calls, namespaces, include/autoload, conditionals, hook timing, CSS/JS dependencies and actual runtime behavior require staging. Source code and literal values are omitted.');
    }
    public static function import($r){return IdeaPress_Snippets::locked($r,function()use($r){
        $s=IdeaPress_WPCode::read(array('id'=>absint($r['id'])));if(is_wp_error($s))throw new RuntimeException($s->get_error_message());if(!is_string($r['base_hash'])||!hash_equals($s['hash'],$r['base_hash']))throw new RuntimeException('Source snippet changed.');$plan=self::plan_item($s,$r['mapping']);if(!$plan['eligible'])throw new RuntimeException(implode(' ',$plan['blockers']));
        $key=$s['id'].':'.$s['hash'].($plan['native_mapping']?':'.hash('sha256',wp_json_encode($plan['native_mapping'])):'');$existing=get_posts(array('post_type'=>IdeaPress_Snippets::TYPE,'post_status'=>array('draft','publish'),'posts_per_page'=>1,'meta_key'=>'_ideapress_import_key','meta_value'=>$key));if($existing)return array('status'=>'already_imported','snippet'=>IdeaPress_Snippets::read(array('id'=>$existing[0]->ID)),'plan'=>$plan);
        $input=new WP_REST_Request('POST');foreach(array_merge(array('title'=>$s['title'].' (IdeaPress)','code_type'=>$s['code_type'],'code'=>$s['code'],'location'=>$plan['native_location'],'priority'=>$plan['native_priority']),$plan['native_mapping']??array()) as $k=>$v)$input->set_param($k,$v);
        $saved=IdeaPress_Snippets::save_unlocked($input);$id=$saved['snippet']['id'];update_post_meta($id,'_ideapress_import_key',$key);update_post_meta($id,'_ideapress_wpcode_source',array('id'=>$s['id'],'hash'=>$s['hash'],'fingerprint'=>self::fingerprint($s),'location'=>$s['location'],'was_active'=>$s['active']));return array('status'=>'imported_inactive','snippet'=>IdeaPress_Snippets::read(array('id'=>$id)),'plan'=>$plan,'source_unchanged'=>true);
    });}
    public static function assert_source_stopped($id){
        $source=get_post_meta($id,'_ideapress_wpcode_source',true);if(!$source)return;
        foreach(get_posts(array('post_type'=>IdeaPress_Snippets::TYPE,'post_status'=>'publish','posts_per_page'=>100,'fields'=>'ids')) as $other)if((int)$other!==(int)$id){$origin=get_post_meta($other,'_ideapress_wpcode_source',true);if($origin&&(int)$origin['id']===(int)$source['id'])throw new RuntimeException('Another active native copy already uses this WPCode source.',409);}
        if(!function_exists('wpcode')||!class_exists('WPCode_Snippet'))return;$post=get_post($source['id']);if(!$post||$post->post_status==='trash')return;$s=IdeaPress_WPCode::read(array('id'=>(int)$source['id']));if(is_wp_error($s))throw new RuntimeException('Source cannot be verified; inspect it before activation.',409);
        if($s['active'])throw new RuntimeException('The original WPCode snippet is still active. Stop it after staging before native activation.',409);
        if(!empty($source['fingerprint'])&&!hash_equals($source['fingerprint'],self::fingerprint($s)))throw new RuntimeException('Source code/settings changed after import; build and review a new inactive copy.',409);
    }
}
