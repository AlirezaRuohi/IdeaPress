<?php
require '/wordpress/wp-load.php';wp_set_current_user(1);
$r=new WP_REST_Request('POST','/ideapress/v1/snippets');foreach(array('title'=>'Fatal native fixture','code_type'=>'php','location'=>'frontend_init','code'=>'trigger_error("native fatal fixture", E_USER_ERROR); /* <strong>unchanged source</strong> */') as $k=>$v)$r->set_param($k,$v);
$s=rest_do_request($r)->get_data()['snippet'];update_option('ideapress_native_fatal_test_id',$s['id'],false);
$r=new WP_REST_Request('POST','/ideapress/v1/snippets/'.$s['id'].'/status');foreach(array('base_hash'=>$s['hash'],'active'=>true,'backup_confirmed'=>true) as $k=>$v)$r->set_param($k,$v);$a=rest_do_request($r);if($a->get_status()!==200)throw new Exception('Fatal fixture activation failed');
wp_set_current_user(0);IdeaPress_Snippets::runtime();
throw new Exception('Fatal fixture unexpectedly completed');
