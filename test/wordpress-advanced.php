<?php
require '/wordpress/wp-load.php';
require_once '/wordpress/wp-content/plugins/ideapress/ideapress.php';
require_once ABSPATH.'wp-admin/includes/plugin.php';
require_once ABSPATH.'wp-admin/includes/file.php';
function check_advanced($ok,$label) { if (!$ok) { throw new Exception('FAILED: '.$label); } echo 'PASS: '.$label."\n"; }
function advanced_rest($method,$path,$params=array()) { $r=new WP_REST_Request($method,$path); foreach ($params as $k=>$v) { $r->set_param($k,$v); } return rest_do_request($r); }
wp_set_current_user(1);
WP_Filesystem(); $unzip=unzip_file('/tmp/elementor.zip',WP_PLUGIN_DIR); check_advanced(!is_wp_error($unzip),'Extract official Elementor 3.31.2');
$activated=activate_plugin('elementor/elementor.php'); check_advanced(!is_wp_error($activated),'Activate actual Elementor plugin');
update_option('elementor_experiment-container','active');
check_advanced(!is_wp_error(unzip_file('/tmp/wpcode.zip',WP_PLUGIN_DIR)),'Extract official WPCode 2.3.9');
wp_clean_plugins_cache(false);
$wpcode=activate_plugin('insert-headers-and-footers/ihaf.php');check_advanced(!is_wp_error($wpcode),'Activate actual WPCode plugin: '.(is_wp_error($wpcode)?$wpcode->get_error_message():''));
check_advanced(!is_wp_error(activate_plugin('ideapress/ideapress.php')),'Activate IdeaPress before subsequent full WordPress boots');
echo "ELEMENTOR_INSTALLED\n";
