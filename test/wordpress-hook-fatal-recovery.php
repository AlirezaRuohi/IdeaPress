<?php
require '/wordpress/wp-load.php';wp_set_current_user(1);$id=get_option('ideapress_hook_fatal_test_id');
if(!$id||get_post_status($id)!=='draft'||strpos(get_post_meta($id,'_ideapress_snippet_error',true),'did not finish')===false)throw new Exception('Early hook fatal did not recover');
foreach(get_option('ideapress_context_fixture_ids',array()) as $other)if(get_post_status($other)!=='publish')throw new Exception('Early fatal disabled unrelated context fixtures');
echo "PASS: A fatal init hook is disabled before the next boot and unrelated native hooks survive\nWORDPRESS_HOOK_FATAL_RECOVERY\n";
