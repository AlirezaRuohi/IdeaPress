<?php
if (!defined('ABSPATH')) { exit; }
final class IdeaPress_Content {
    private static function source($id){$p=get_post(absint($id));if(!$p||!in_array($p->post_type,array('post','page'),true)||!current_user_can('edit_post',$p->ID))throw new RuntimeException('Editable post/page not found.',403);$s=array('id'=>$p->ID,'type'=>$p->post_type,'status'=>$p->post_status,'elementor_managed'=>get_post_meta($p->ID,'_elementor_edit_mode',true)==='builder','title'=>$p->post_title,'content'=>$p->post_content,'excerpt'=>$p->post_excerpt);if(strlen(wp_json_encode($s))>1500000)throw new RuntimeException('Content exceeds supported source size.',400);$s['hash']=hash('sha256',wp_json_encode($s));return $s;}
    public static function read($r){try{return self::source($r['id']);}catch(Throwable $e){return new WP_Error('ideapress_content',$e->getMessage(),array('status'=>403));}}
    public static function patch($r){
        $id=absint($r['id']);$key='ideapress_content_lock_'.$id;$locked=false;
        try{if(!add_option($key,time(),'',false))throw new RuntimeException('Another content edit is running.',409);$locked=true;$s=self::source($id);if(!is_string($r['base_hash'])||!hash_equals($s['hash'],$r['base_hash']))throw new RuntimeException('Content changed; read it again.',409);
            $edits=$r['edits'];if(!is_array($edits)||count($edits)<1||count($edits)>20)throw new RuntimeException('Use 1 to 20 exact edits.',400);$out=$s;$fields=array();
            foreach($edits as $edit){$field=$edit['field']??'content';$old=$edit['old_text']??'';if($field==='content'&&$s['elementor_managed'])throw new RuntimeException('Use patch_elementor for Elementor-managed content.',409);$new=$edit['new_text']??null;if(!in_array($field,array('title','content','excerpt'),true)||!is_string($old)||$old===''||!is_string($new)||strlen($new)>500000||substr_count($out[$field],$old)!==1)throw new RuntimeException('Each exact edit must match once in title/content/excerpt.',409);$out[$field]=str_replace($old,$new,$out[$field]);$fields[$field]=true;}
            // Validate every edit before mutation; WordPress hooks/revisions remain intact.
            $backup=wp_insert_post(wp_slash(array('post_type'=>'revision','post_status'=>'inherit','post_parent'=>$id,'post_title'=>$s['title'],'post_content'=>$s['content'],'post_excerpt'=>$s['excerpt'],'post_author'=>get_current_user_id())),true);if(!$backup||is_wp_error($backup))throw new RuntimeException('Could not snapshot content.');
            $data=array('ID'=>$id);foreach(array_keys($fields) as $field)$data['post_'.$field]=$out[$field];$result=wp_update_post(wp_slash($data),true);if(is_wp_error($result))throw new RuntimeException($result->get_error_message());return array('saved'=>true,'backup_revision_id'=>$backup,'document'=>self::source($id));
        }catch(Throwable $e){return new WP_Error('ideapress_content',$e->getMessage(),array('status'=>in_array($e->getCode(),array(400,403),true)?$e->getCode():409));}finally{if($locked)delete_option($key);}
    }
}
