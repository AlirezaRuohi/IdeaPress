<?php
require '/wordpress/wp-load.php';$uuid=get_option('ideapress_connection_fixture_uuid');$error=new WP_Error();IdeaPress_Connection::auth_errors($error,get_user_by('id',1),array('uuid'=>$uuid),'not-used');
if(!$error->has_errors())throw new Exception('Non-REST use must be denied for a scoped credential');echo "PASS: Scoped application passwords cannot authenticate XML-RPC or browser login\nWORDPRESS_CONNECTION_NONREST_PASSED\n";
