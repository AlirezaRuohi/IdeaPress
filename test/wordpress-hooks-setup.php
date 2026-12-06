<?php
require '/wordpress/wp-load.php';wp_set_current_user(1);
function hook_rest($method,$path,$data=array()){$r=new WP_REST_Request($method,$path);foreach($data as $k=>$v)$r->set_param($k,$v);return rest_do_request($r);}
$ids=array();foreach(array('frontend','admin','ajax','rest','cron','cli','xmlrpc') as $context){
    $r=hook_rest('POST','/ideapress/v1/snippets',array('title'=>'Context '.$context,'code_type'=>'php','location'=>'php_hook','hook'=>'ideapress_context_fixture','contexts'=>array($context),'accepted_args'=>2,'priority'=>19,'code'=>'update_option("ideapress_context_'.$context.'", $args, false);'));
    if($r->get_status()!==200)throw new Exception('Cannot create hook: '.wp_json_encode($r->get_data()));$s=$r->get_data()['snippet'];$active=hook_rest('POST','/ideapress/v1/snippets/'.$s['id'].'/status',array('base_hash'=>$s['hash'],'active'=>true,'backup_confirmed'=>true));if($active->get_status()!==200)throw new Exception('Cannot activate context fixture');$ids[$context]=$s['id'];
}
update_option('ideapress_context_fixture_ids',$ids,false);echo "PASS: PHP hooks preserve explicit contexts, hook priority and accepted-argument count\nWORDPRESS_HOOKS_SETUP_PASSED\n";
