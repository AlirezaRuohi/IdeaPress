<?php
if (!defined('ABSPATH')) { exit; }
final class IdeaPress_Upload {
    public static function status($r) {
        $posts=get_posts(array('post_type'=>'attachment','post_status'=>'inherit','posts_per_page'=>1,'meta_key'=>'_ideapress_upload_id','meta_value'=>sanitize_text_field((string)$r['upload_id'])));
        if(!$posts)return array('found'=>false);$id=$posts[0]->ID;return array('found'=>true,'id'=>$id,'url'=>wp_get_attachment_url($id));
    }
    public static function receive($r) {
        $tmp=null;$key=null;$locked=false;
        try {
            if(!current_user_can('upload_files'))throw new RuntimeException('Upload permission required.');
            $id=(string)$r['upload_id'];if(!preg_match('/^[a-f0-9-]{36}$/D',$id))throw new RuntimeException('Invalid upload identifier.');
            $existing=self::status($r);if($existing['found'])return $existing;
            $key='ideapress_upload_'.str_replace('-','',$id);if(!add_option($key,time(),'',false))throw new RuntimeException('This upload is already running; inspect status.');
            $locked=true;
            $bytes=base64_decode((string)$r['base64'],true);if($bytes===false||strlen($bytes)<8||strlen($bytes)>2*1024*1024)throw new RuntimeException('Upload must be a raster image up to 2 MiB.');
            require_once ABSPATH.'wp-admin/includes/file.php';require_once ABSPATH.'wp-admin/includes/media.php';require_once ABSPATH.'wp-admin/includes/image.php';
            $tmp=wp_tempnam('ideapress-image');if(!$tmp||file_put_contents($tmp,$bytes)!==strlen($bytes))throw new RuntimeException('Could not stage image.');
            $image=wp_getimagesize($tmp);$allowed=array('image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','image/gif'=>'gif');
            if(!$image||!isset($allowed[$image['mime']])||$image['mime']!==$r['mime']||$image[0]*$image[1]>20000000)throw new RuntimeException('Invalid MIME, unsupported image, or excessive dimensions.');
            $name=sanitize_file_name(pathinfo((string)$r['name'],PATHINFO_FILENAME)).'.'.$allowed[$image['mime']];
            $attachment=media_handle_sideload(array('name'=>$name,'type'=>$image['mime'],'tmp_name'=>$tmp,'error'=>0,'size'=>strlen($bytes)),0,null,array('post_author'=>get_current_user_id()));
            if(is_wp_error($attachment))throw new RuntimeException($attachment->get_error_message());$tmp=null;update_post_meta($attachment,'_ideapress_upload_id',$id);update_post_meta($attachment,'_wp_attachment_image_alt',sanitize_text_field((string)$r['alt_text']));
            return array('found'=>true,'id'=>$attachment,'url'=>wp_get_attachment_url($attachment),'mime'=>$image['mime'],'bytes'=>strlen($bytes),'actor'=>array('id'=>get_current_user_id(),'login'=>wp_get_current_user()->user_login));
        }catch(Throwable $e){return new WP_Error('ideapress_upload',$e->getMessage(),array('status'=>409));}
        finally{if($tmp&&file_exists($tmp))unlink($tmp);if($locked)delete_option($key);}
    }
}
