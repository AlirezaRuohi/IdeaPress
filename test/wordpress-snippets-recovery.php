<?php
require '/wordpress/wp-load.php';wp_set_current_user(1);$id=get_option('ideapress_native_fatal_test_id');
if(!$id||get_post_status($id)!=='draft'||strpos(get_post_meta($id,'_ideapress_snippet_error',true),'did not finish')===false)throw new Exception('Fatal native snippet was not disabled by shutdown guard');
if(strpos(get_post($id)->post_content,'<strong>unchanged source<\/strong>')===false)throw new Exception('Anonymous fatal recovery re-filtered or changed source code');
echo "PASS: Fatal PHP request disables only the failed snippet before the next request\n";
if(get_option('ideapress_native_snippet_lock')!==false)throw new Exception('Runtime fatal left a mutation lock');
ob_start();IdeaPress_Snippets::admin_page();$html=ob_get_clean();if(strpos($html,'IDEAPRESS_DISABLE_SNIPPETS')===false||strpos($html,'Fatal native fixture')===false)throw new Exception('Recovery admin page not available');
echo "PASS: Owner can inspect disabled code and recovery switch in native admin screen\n";
echo "WORDPRESS_NATIVE_RECOVERY_PASSED\n";
