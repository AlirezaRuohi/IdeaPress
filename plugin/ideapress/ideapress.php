<?php
/**
 * Plugin Name: IdeaPress Bridge
 * Description: Connect WordPress to your self-hosted IdeaPress dashboard and MCP server.
 * Version: 1.0.0
 * Update URI: false
 * Requires at least: 6.5
 * Requires PHP: 8.1
 * Author: IdeaPress
 * License: GPL-2.0-or-later
 * Text Domain: ideapress
 * Domain Path: /languages
 */
if (!defined('ABSPATH')) { exit; }
add_action('init', function () {
    load_plugin_textdomain('ideapress', false, dirname(plugin_basename(__FILE__)) . '/languages');
});
require_once __DIR__ . '/includes/class-ideapress.php';
IdeaPress_Bridge::boot();
require_once __DIR__ . '/includes/class-ideapress-connection.php';
IdeaPress_Connection::boot();
register_deactivation_hook(__FILE__,array('IdeaPress_Connection','deactivate'));
require_once __DIR__ . '/includes/class-ideapress-snippets.php';
add_action('init', array('IdeaPress_Snippets','register'));
add_action('plugins_loaded',array('IdeaPress_Snippets','hook_runtime'),0);
// REST is dispatched before wp; code must never execute before REST_REQUEST is known.
foreach(array('wp','admin_init') as $hook)add_action($hook, function(){ if(get_option('ideapress_native_snippets_enabled',false))IdeaPress_Snippets::runtime(); },1);
add_action('admin_menu', array('IdeaPress_Snippets','admin_menu'));
add_action('rest_api_init',function(){require_once __DIR__.'/includes/class-ideapress-publish.php';IdeaPress_Snippets::routes();});
// Open the signed probe envelope before early native hooks and optimizer buffers.
add_action('plugins_loaded',function(){if(isset($_SERVER['HTTP_X_IDEAPRESS_PROBE'])){require_once __DIR__.'/includes/class-ideapress-publish.php';IdeaPress_Publish::probe_headers();}},-1);
// Administrative modules are loaded only for REST requests, not public page views.
add_action('rest_api_init', function () {
    require_once __DIR__ . '/includes/class-ideapress-advanced.php';
    IdeaPress_Advanced::routes();
    require_once __DIR__.'/includes/class-ideapress-native-media.php';
    IdeaPress_Native_Media::routes();
});
