<?php
if (!defined('ABSPATH')) { exit; }

final class IdeaPress_Native_Media {
    const MAX_BYTES = 2097152;
    const EXTENSIONS = array('image/webp'=>'webp','image/jpeg'=>'jpg','image/png'=>'png','image/gif'=>'gif');

    public static function routes() {
        register_rest_route('ideapress/v1','/native-media',array(
            array('methods'=>'GET','permission_callback'=>array(__CLASS__,'allowed'),'callback'=>array(__CLASS__,'inspect')),
            array('methods'=>'POST','permission_callback'=>array(__CLASS__,'allowed'),'callback'=>array(__CLASS__,'receive')),
        ));
    }

    public static function allowed() {
        $allowed=IdeaPress_Bridge::allowed();
        if (is_wp_error($allowed)) { return $allowed; }
        return current_user_can('upload_files') ? true : new WP_Error('ideapress_media_permission','Upload permission is required.',array('status'=>403));
    }

    private static function uuid($value) {
        return is_string($value) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/Di',$value);
    }

    private static function target($value) {
        if ($value===null) { return null; }
        $id=filter_var($value,FILTER_VALIDATE_INT,array('options'=>array('min_range'=>1)));
        $post=$id ? get_post($id) : null;
        if (!$post || !in_array($post->post_type,array('post','page'),true) || $post->post_status==='trash' || !current_user_can('edit_post',$id)) {
            return new WP_Error('ideapress_media_target','The selected post or page is unavailable or cannot be edited.',array('status'=>403));
        }
        return $post;
    }

    public static function inspect($request) {
        if ($request['upload_id']!==null) {
            if (!self::uuid($request['upload_id'])) { return new WP_Error('ideapress_media_id','Invalid media upload ID.',array('status'=>400)); }
            $record=get_option(self::key($request['upload_id']),null);
            if (!$record || $record['user']!==get_current_user_id() || empty($record['receipt'])) {
                return new WP_Error('ideapress_media_receipt','No completed receipt for this user.',array('status'=>404));
            }
            $receipt=$record['receipt'];
            if ($receipt['status']!=='succeeded') { return $receipt; }
            $post=self::target($receipt['post_id']);
            if (is_wp_error($post)) { return $post; }
            $actual=self::attachment($receipt['media_id']);
            if (!$actual || $actual['sha256']!==$receipt['sha256'] || ($post && (int)get_post_thumbnail_id($post)!==$receipt['media_id'])) {
                return new WP_Error('ideapress_media_changed','The current WordPress state no longer matches this receipt.',array('status'=>409));
            }
            return array_merge($receipt,$actual);
        }
        $post=self::target($request['post_id']);
        if (is_wp_error($post)) { return $post; }
        return array('protocol'=>1,'post_id'=>$post ? (int)$post->ID : null,'previous_featured_media'=>$post ? (int)get_post_thumbnail_id($post) : 0);
    }

    private static function key($id) {
        return 'ideapress_native_media_'.strtolower(str_replace('-','',$id));
    }

    private static function reserve_option($key,$value) {
        global $wpdb;
        // add_option() may update on a duplicate-key race. A receipt or
        // per-post lock must have exactly one winner across PHP requests.
        $inserted=$wpdb->query($wpdb->prepare("INSERT IGNORE INTO {$wpdb->options} (option_name,option_value,autoload) VALUES (%s,%s,'no')",$key,maybe_serialize($value)));
        wp_cache_delete($key,'options');
        wp_cache_delete('notoptions','options');
        return $inserted===1;
    }

    private static function release_option($key,$value) {
        global $wpdb;
        $wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_name=%s AND option_value=%s",$key,$value));
        wp_cache_delete($key,'options');
    }

    private static function reserve_post($key,$lease) {
        if (self::reserve_option($key,$lease)) { return true; }
        $existing=get_option($key,'');
        if (is_string($existing) && preg_match('/^[a-f0-9-]{36}:(\d+)$/Di',$existing,$match) && (int)$match[1]<time()) {
            self::release_option($key,$existing);
            return self::reserve_option($key,$lease);
        }
        return false;
    }

    private static function bounded_raster($bytes,$mime) {
        $size=strlen($bytes);
        if ($mime==='image/png') {
            for ($at=8; $at+12<=$size;) {
                $length=unpack('N',substr($bytes,$at,4))[1];
                $type=substr($bytes,$at+4,4);
                $at+=12+$length;
                if ($at>$size || $type==='acTL') { return false; }
                if ($type==='IEND') { return $length===0 && $at===$size; }
            }
            return false;
        }
        if ($mime==='image/webp') {
            if ($size<20 || substr($bytes,0,4)!=='RIFF' || substr($bytes,8,4)!=='WEBP' || unpack('V',substr($bytes,4,4))[1]+8!==$size) { return false; }
            for ($at=12; $at+8<=$size;) {
                $type=substr($bytes,$at,4);
                $length=unpack('V',substr($bytes,$at+4,4))[1];
                if (in_array($type,array('ANIM','ANMF'),true) || ($type==='VP8X' && ($length!==10 || $at+8>=$size || (ord($bytes[$at+8])&2)))) { return false; }
                $at+=8+$length+($length%2);
                if ($at===$size) { return true; }
            }
            return false;
        }
        if ($mime==='image/gif') {
            $flags=ord($bytes[10]);
            $at=13+(($flags&128) ? 3*(2<<($flags&7)) : 0);
            $frames=0;
            while ($at<$size) {
                $marker=ord($bytes[$at++]);
                if ($marker===59) { return $frames===1 && $at===$size; }
                if ($marker===44) {
                    if (++$frames>1 || $at+10>$size) { return false; }
                    $screen=unpack('vwidth/vheight',substr($bytes,6,4));
                    $frame=unpack('vx/vy/vwidth/vheight',substr($bytes,$at,8));
                    if ($frame['x']+$frame['width']>$screen['width'] || $frame['y']+$frame['height']>$screen['height']) { return false; }
                    $flags=ord($bytes[$at+8]);
                    $at+=10+(($flags&128) ? 3*(2<<($flags&7)) : 0);
                } elseif ($marker===33) { $at++; }
                else { return false; }
                while ($at<$size && ord($bytes[$at])) { $at+=1+ord($bytes[$at]); }
                $at++;
            }
            return false;
        }
        return $mime==='image/jpeg' && substr($bytes,-2)==="\xff\xd9";
    }

    private static function attachment($id) {
        $attachment=get_post($id);
        $path=get_attached_file($id,true);
        $meta=wp_get_attachment_metadata($id,true);
        $url=wp_get_attachment_url($id);
        if (!$attachment || $attachment->post_type!=='attachment' || !$path || !is_readable($path) || !$url || !is_array($meta)) { return null; }
        $sha=hash_file('sha256',$path);
        if (!$sha) { return null; }
        return array('media_id'=>(int)$id,'source_url'=>$url,'mime_type'=>get_post_mime_type($id),
            'size_bytes'=>filesize($path),'width'=>(int)($meta['width']??0),'height'=>(int)($meta['height']??0),
            'sha256'=>$sha,'alt_text'=>(string)get_post_meta($id,'_wp_attachment_image_alt',true),
            'title'=>$attachment->post_title,'caption'=>$attachment->post_excerpt,'description'=>$attachment->post_content,
            'sizes'=>(object)($meta['sizes']??array()));
    }

    public static function receive($request) {
        $r=$request->get_json_params();
        $previous=$r['approved_previous']??null;
        if (!self::uuid($r['upload_id']??null) || !self::uuid($r['request_id']??null) || !is_int($previous) || $previous<0 ||
            !is_bool($r['set_as_featured']??null) || $r['set_as_featured']!==isset($r['post_id']) ||
            (!isset($r['post_id']) && $previous!==0) || !is_string($r['sha256']??null) || !preg_match('/^[a-f0-9]{64}$/D',$r['sha256'])) {
            return new WP_Error('ideapress_media_manifest','Invalid media manifest.',array('status'=>400));
        }
        $post=self::target($r['post_id']??null);
        if (is_wp_error($post)) { return $post; }
        $mime=$r['mime_type']??'';
        $encoded=$r['base64']??null;
        if (!is_string($mime) || !isset(self::EXTENSIONS[$mime]) || !is_string($encoded) || strlen($encoded)>2796204) {
            return new WP_Error('ideapress_media_format','Unsupported format or size.',array('status'=>415));
        }
        $bytes=base64_decode($encoded,true);
        if ($bytes===false || strlen($bytes)<16 || strlen($bytes)>self::MAX_BYTES ||
            strlen($bytes)!==($r['size_bytes']??null) || !hash_equals($r['sha256'],hash('sha256',$bytes))) {
            return new WP_Error('ideapress_media_integrity','Image SHA-256 or length did not match.',array('status'=>422));
        }
        $name=$r['filename']??'';
        if (!is_string($name) || !preg_match('~^[^/\\\\:\x00-\x1f\x7f]{1,180}$~uD',$name)) {
            return new WP_Error('ideapress_media_filename','Expected a filename without a path.',array('status'=>400));
        }
        $name=sanitize_file_name(pathinfo($name,PATHINFO_FILENAME)).'.'.self::EXTENSIONS[$mime];
        $alt=sanitize_text_field($r['alt_text']??'');
        $title=sanitize_text_field($r['title']??'') ?: pathinfo($name,PATHINFO_FILENAME);
        $caption=sanitize_textarea_field($r['caption']??'');
        $description=sanitize_textarea_field($r['description']??'');
        $user=get_current_user_id();
        $key=self::key($r['upload_id']);
        $fingerprint=hash('sha256',wp_json_encode(array($r['request_id'],$post ? $post->ID : null,$previous,$name,$mime,$r['sha256'],$alt,$title,$caption,$description)));
        $record=array('user'=>$user,'fingerprint'=>$fingerprint);
        if (!self::reserve_option($key,$record)) {
            $old=get_option($key);
            if (is_array($old) && $old['user']===$user && $old['fingerprint']===$fingerprint && isset($old['receipt'])) {
                $request['upload_id']=$r['upload_id'];
                return self::inspect($request);
            }
            return new WP_Error('ideapress_media_replay','Upload ID is already in use. Inspect the original receipt.',array('status'=>409));
        }

        $tmp=null;$written=null;$attachment=0;$changed=false;$locked=false;
        $post_id=$post ? (int)$post->ID : null;
        $post_lock=$post ? 'ideapress_media_post_'.$post_id : null;
        $lease=$r['upload_id'].':'.(time()+300);
        try {
            if ($post) {
                $locked=self::reserve_post($post_lock,$lease);
                if (!$locked || (int)get_post_thumbnail_id($post)!==$previous) { throw new RuntimeException('The target image or another update changed. Review the latest state.'); }
            }
            require_once ABSPATH.'wp-admin/includes/file.php';
            require_once ABSPATH.'wp-admin/includes/media.php';
            require_once ABSPATH.'wp-admin/includes/image.php';
            $tmp=wp_tempnam('ideapress-native-media');
            if (!$tmp || file_put_contents($tmp,$bytes)!==strlen($bytes)) { throw new RuntimeException('Could not stage image in WordPress.'); }
            $image=wp_getimagesize($tmp);
            if (!$image || $image['mime']!==$mime || $image[0]<1 || $image[1]<1 || max($image[0],$image[1])>8192 ||
                $image[0]*$image[1]>20000000 || $image[0]!==($r['width']??null) || $image[1]!==($r['height']??null) ||
                !self::bounded_raster($bytes,$mime)) { throw new RuntimeException('File format or dimensions failed validation.'); }
            $memory=wp_convert_hr_to_bytes(ini_get('memory_limit'));
            if ($memory>0 && 8*$image[0]*$image[1]+memory_get_usage(true)+8388608>$memory) {
                throw new RuntimeException('Image dimensions exceed the memory budget on this WordPress host.');
            }
            $editor=wp_get_image_editor($tmp,array('mime_type'=>$mime));
            if (is_wp_error($editor)) { throw new RuntimeException('WordPress could not decode this image. Check GD or Imagick format support.'); }
            unset($editor);

            $input_file=array('name'=>$name,'type'=>$mime,'tmp_name'=>$tmp,'error'=>0,'size'=>strlen($bytes));
            $file=wp_handle_sideload($input_file,array('test_form'=>false,'mimes'=>array(self::EXTENSIONS[$mime]=>$mime)));
            if (!empty($file['error']) || empty($file['file'])) { throw new RuntimeException('WordPress rejected the media file.'); }
            $written=$file['file'];$tmp=null;
            $id=wp_insert_attachment(wp_slash(array('post_mime_type'=>$mime,'post_title'=>$title,'post_excerpt'=>$caption,
                'post_content'=>$description,'post_status'=>'inherit','post_author'=>$user)),$written,0,true);
            if (is_wp_error($id) || !$id) { throw new RuntimeException('WordPress did not create a media attachment.'); }
            $attachment=(int)$id;
            add_filter('big_image_size_threshold','__return_false',PHP_INT_MAX);
            add_filter('wp_image_maybe_exif_rotate','__return_false',PHP_INT_MAX);
            try {
                $metadata=wp_generate_attachment_metadata($attachment,$written);
                wp_update_attachment_metadata($attachment,$metadata);
            } finally {
                remove_filter('wp_image_maybe_exif_rotate','__return_false',PHP_INT_MAX);
                remove_filter('big_image_size_threshold','__return_false',PHP_INT_MAX);
            }
            update_post_meta($attachment,'_wp_attachment_image_alt',wp_slash($alt));
            $actual=self::attachment($attachment);
            if (!$actual || $actual['sha256']!==$r['sha256'] || $actual['size_bytes']!==strlen($bytes) ||
                $actual['mime_type']!==$mime || $actual['width']!==$image[0] || $actual['height']!==$image[1] || $actual['alt_text']!==$alt) {
                throw new RuntimeException('Media Library verification failed.');
            }
            if ($post) {
                wp_cache_delete($post_id,'post_meta');
                if ((int)get_post_thumbnail_id($post_id)!==$previous) { throw new RuntimeException('The featured image changed during upload.'); }
                if (!wp_get_attachment_image($attachment,'thumbnail')) { throw new RuntimeException('WordPress cannot render the attachment as a featured image.'); }
                $changed=true;
                set_post_thumbnail($post_id,$attachment);
                wp_cache_delete($post_id,'post_meta');
                if ((int)get_post_thumbnail_id($post_id)!==$attachment) { throw new RuntimeException('WordPress did not verify the featured image assignment.'); }
            }
            $receipt=array_merge($actual,array('status'=>'succeeded','post_id'=>$post_id,'featured_image_updated'=>!!$post,
                'previous_featured_media'=>$previous,'verification_status'=>'verified','error_code'=>null,'error_message'=>null));
        } catch (Throwable $error) {
            $restored=true;
            if ($changed) {
                wp_cache_delete($post_id,'post_meta');
                $current=(int)get_post_thumbnail_id($post_id);
                if ($current===$attachment) {
                    try {
                        if ($previous) { update_post_meta($post_id,'_thumbnail_id',$previous); }
                        else { delete_post_thumbnail($post_id); }
                    } catch (Throwable $rollback_error) { $restored=false; }
                    wp_cache_delete($post_id,'post_meta');
                    $restored=$restored && (int)get_post_thumbnail_id($post_id)===$previous;
                } elseif ($current!==$previous) { $restored=false; }
            }
            if ($restored) {
                try {
                    if ($attachment) { $restored=(bool)wp_delete_attachment($attachment,true); }
                    elseif ($written && file_exists($written)) { wp_delete_file($written);$restored=!file_exists($written); }
                } catch (Throwable $cleanup_error) { $restored=false; }
            }
            $receipt=array('status'=>$restored&&($attachment||$written||$changed)?'rolled_back':'failed',
                'verification_status'=>$restored?'previous_state_preserved':'manual_review_required',
                'error_code'=>$restored?'WORDPRESS_MEDIA_FAILED':'WORDPRESS_MEDIA_RECOVERY_REQUIRED',
                'error_message'=>$error instanceof RuntimeException ? $error->getMessage() : 'WordPress failed while processing the media file.');
        } finally {
            if ($tmp && file_exists($tmp)) { wp_delete_file($tmp); }
            if ($locked) { self::release_option($post_lock,$lease); }
        }
        update_option($key,array_merge($record,array('receipt'=>$receipt)),false);
        return $receipt;
    }
}
