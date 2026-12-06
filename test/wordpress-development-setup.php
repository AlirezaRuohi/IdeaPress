<?php
require '/wordpress/wp-load.php';wp_set_current_user(1);require_once ABSPATH.'wp-admin/includes/plugin.php';require_once ABSPATH.'wp-admin/includes/file.php';
$r=activate_plugin('insert-headers-and-footers/ihaf.php');if(is_wp_error($r))throw new Exception($r->get_error_message());
if(!defined('FS_METHOD'))define('FS_METHOD','direct');WP_Filesystem();ini_set('memory_limit','768M');
$r=unzip_file('/tmp/woocommerce.zip',WP_PLUGIN_DIR);if(is_wp_error($r))throw new Exception($r->get_error_message());
wp_clean_plugins_cache();$r=activate_plugin('woocommerce/woocommerce.php');if(is_wp_error($r))throw new Exception($r->get_error_message());
echo "PASS: Activate official WooCommerce 10.3.8 and WPCode before a full fresh WordPress boot\nWORDPRESS_DEVELOPMENT_SETUP\n";
