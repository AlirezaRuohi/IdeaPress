<?php
// The runner prepends a request context before WordPress boot for each fresh request.
require '/wordpress/wp-load.php';wp_set_current_user(1);
if(IdeaPress_Snippets::request_context()!==$fixture_context)throw new Exception('Incorrect request context: '.IdeaPress_Snippets::request_context());
foreach(array('frontend','admin','ajax','rest','cron','cli','xmlrpc') as $name)delete_option('ideapress_context_'.$name);
do_action('ideapress_context_fixture','one','two','ignored');
foreach(array('frontend','admin','ajax','rest','cron','cli','xmlrpc') as $name){$value=get_option('ideapress_context_'.$name,false);if($name===$fixture_context?($value!==array('one','two')):($value!==false))throw new Exception('Context leaked or wrong accepted arguments: '.$name);}
echo 'PASS: Explicit '.$fixture_context." PHP hook executes only in its selected context and receives bounded positional arguments\nWORDPRESS_HOOKS_CONTEXT_PASSED\n";
