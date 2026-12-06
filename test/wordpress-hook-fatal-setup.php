<?php
require '/wordpress/wp-load.php';wp_set_current_user(1);
$r=new WP_REST_Request('POST','/ideapress/v1/snippets');foreach(array('title'=>'Fatal hook fixture','code_type'=>'php','location'=>'php_hook','hook'=>'init','contexts'=>array('frontend'),'priority'=>1,'accepted_args'=>0,'code'=>'trigger_error("native hook fatal fixture", E_USER_ERROR);') as $k=>$v)$r->set_param($k,$v);
$result=rest_do_request($r);if($result->get_status()!==200)throw new Exception('Hook fatal setup could not save fixture');$s=$result->get_data()['snippet'];update_option('ideapress_hook_fatal_test_id',$s['id'],false);
$r=new WP_REST_Request('POST','/ideapress/v1/snippets/'.$s['id'].'/status');foreach(array('base_hash'=>$s['hash'],'active'=>true,'backup_confirmed'=>true) as $k=>$v)$r->set_param($k,$v);if(rest_do_request($r)->get_status()!==200)throw new Exception('Hook fatal fixture activation failed');
echo "WORDPRESS_HOOK_FATAL_SETUP\n";
