<?php
require '/wordpress/wp-load.php';require_once ABSPATH.'wp-admin/includes/plugin.php';wp_set_current_user(1);
$r=activate_plugin('ideapress/ideapress.php');if(is_wp_error($r))throw new Exception($r->get_error_message());
switch_theme('ideapress-smoke');
function smoke_rest($method,$path,$data=array()){$r=new WP_REST_Request($method,$path);foreach($data as $k=>$v)$r->set_param($k,$v);$out=rest_do_request($r);if($out->get_status()!==200)throw new Exception(wp_json_encode($out->get_data()));return $out->get_data();}
