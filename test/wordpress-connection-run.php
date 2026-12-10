<?php
$_SERVER['HTTPS']='on';$_SERVER['REMOTE_ADDR']='127.0.0.1';require '/wordpress/wp-load.php';wp_set_current_user(1);if(!defined('REST_REQUEST'))define('REST_REQUEST',true);
function connect_check($ok,$label){if(!$ok)throw new Exception('FAILED: '.$label);echo 'PASS: '.$label."\n";}
function connect_rest($method,$path,$params=array()){$r=new WP_REST_Request($method,$path);foreach($params as $k=>$v)$r->set_param($k,$v);return rest_do_request($r);}
add_filter('wp_is_application_passwords_available','__return_true');
$site=untrailingslashit(site_url());$server='https://1.1.1.1';$sent=array();
add_filter('pre_http_request',function($pre,$args,$url)use(&$sent){
    if(strpos($url,'https://1.1.1.1/connect/')!==0)return new WP_Error('fixture_no_network','Unexpected network disabled');
    $data=json_decode($args['body'],true);$sent[]=array('path'=>$url,'body'=>$data,'args'=>$args);
    if(strpos($url,'/verify')!==false)$body=array('ready'=>true,'exchange_token'=>str_repeat('e',43));
    else $body=array('status'=>'verified','phase'=>'ready');
    return array('headers'=>array(),'response'=>array('code'=>200),'body'=>wp_json_encode($body),'cookies'=>array(),'filename'=>null);
},10,3);
$a=array('connection_id'=>wp_generate_uuid4(),'state'=>str_repeat('s',43),'server'=>$server,'site_url'=>$site,'access'=>'manage');
$nonce=wp_create_nonce(IdeaPress_Connection::nonce_action($a));$before=count(WP_Application_Passwords::get_user_application_passwords(1));
connect_check(connect_rest('GET','/ideapress/v1/connect/info')->get_data()['protocol']===1,'Anonymous discovery exposes protocol/readiness without credential data');
connect_check(is_wp_error(IdeaPress_Connection::authorize($a,'bad')),'WordPress connection requires consent nonce');
connect_check(count(WP_Application_Passwords::get_user_application_passwords(1))===$before,'Bad consent does not issue a credential');
$subscriber=wp_insert_user(array('user_login'=>'connection-subscriber','user_pass'=>wp_generate_password(),'role'=>'subscriber'));wp_set_current_user($subscriber);
connect_check(is_wp_error(IdeaPress_Connection::authorize($a,$nonce)),'A non-administrator cannot grant administrator-level connection');wp_set_current_user(1);
add_filter('wp_is_application_passwords_available_for_user','__return_false');connect_check(is_wp_error(IdeaPress_Connection::authorize($a,$nonce))&&count(WP_Application_Passwords::get_user_application_passwords(1))===$before,'Disabled application passwords are detected before any credential is created');remove_filter('wp_is_application_passwords_available_for_user','__return_false');
$result=IdeaPress_Connection::authorize($a,$nonce);connect_check(!is_wp_error($result)&&$result['status']==='verified','Human-approved flow creates one real WordPress Application Password and accepts server verification');
connect_check(count(WP_Application_Passwords::get_user_application_passwords(1))===$before+1,'Exactly one dedicated credential was issued');
$wire=$sent[1]['body'];connect_check(strlen($wire['password'])>=24&&$wire['username']===wp_get_current_user()->user_login,'Credential is transferred in the server-to-server body only');
connect_check($sent[1]['args']['redirection']===0&&$sent[1]['args']['sslverify']===true,'Credential exchange refuses redirects and requires TLS validation');
connect_check(strpos(wp_json_encode($result),$wire['password'])===false&&strpos($result['return_url'],'password')===false,'Browser result and return URL never contain credential');
$authenticated=wp_authenticate_application_password(null,$wire['username'],$wire['password']);connect_check($authenticated instanceof WP_User&&$authenticated->ID===1,'Issued credential authenticates with the actual WordPress password hash');
connect_check(connect_rest('GET','/ideapress/v1/connection/self')->get_data()['credential_uuid']===$wire['credential_uuid'],'Authenticated identity proves the exact credential/intent binding');
$again=IdeaPress_Connection::authorize($a,$nonce);connect_check(!empty($again['already_attempted'])&&count(WP_Application_Passwords::get_user_application_passwords(1))===$before+1,'Consent replay does not mint or transmit another credential');
$modified=$a;$modified['access']='read';connect_check(is_wp_error(IdeaPress_Connection::authorize($modified,$nonce)),'Changing approved access invalidates the nonce');
$workspace_server = 'https://1.1.1.1/w/12345678-1234-4234-8234-123456789abc';
connect_check(IdeaPress_Connection::server_url($workspace_server.'/') === $workspace_server, 'Bridge accepts the canonical hosted workspace URL');
foreach(array('http://example.com','https://127.0.0.1','https://user:secret@example.com','https://example.com/path') as $bad){$rejected=false;try{IdeaPress_Connection::server_url($bad);}catch(Throwable $e){$rejected=true;}connect_check($rejected,'Server callback rejects insecure/private/credential/path destinations');}
$read=$a;$read['connection_id']=wp_generate_uuid4();$read['access']='read';
connect_check(is_wp_error(IdeaPress_Connection::authorize($read,wp_create_nonce(IdeaPress_Connection::nonce_action($read))))&&count(WP_Application_Passwords::get_user_application_passwords(1))===$before+1,'Another intent cannot silently issue a duplicate credential for the same server');
WP_Application_Passwords::delete_application_password(1,$wire['credential_uuid']);
$read_result=IdeaPress_Connection::authorize($read,wp_create_nonce(IdeaPress_Connection::nonce_action($read)));$read_wire=$sent[count($sent)-1]['body'];
$_SERVER['REQUEST_METHOD']='GET';ob_start();IdeaPress_Connection::landing();$landing=ob_get_clean();connect_check(strpos($landing,esc_html__('Read only','ideapress'))!==false&&strpos($landing,$read_wire['password'])===false,'WordPress-first connection status lists scopes without exposing the credential');
add_filter('pre_determine_locale', $spanish = static fn() => 'es_ES');
unload_textdomain('ideapress', true);
ob_start(); IdeaPress_Connection::landing(); $spanish_landing = ob_get_clean();
connect_check(str_contains($spanish_landing,'Conectar con IdeaPress') && str_contains($spanish_landing,'Solo lectura') && !str_contains($spanish_landing,$read_wire['password']), 'WordPress loads the bundled language catalog and preserves credential privacy');
remove_filter('pre_determine_locale',$spanish);
unload_textdomain('ideapress', true);
connect_check($read_result['status']==='verified','Read-only consent creates a separately scoped credential');wp_authenticate_application_password(null,$read_wire['username'],$read_wire['password']);
$post_count=wp_count_posts()->publish;connect_check(connect_rest('POST','/wp/v2/posts',array('title'=>'Must not write','status'=>'publish'))->get_status()===403,'Bridge enforces read-only at REST dispatch even without the IdeaPress server');
connect_check(connect_rest('GET','/custom-plugin/v1/run')->get_status()===403,'Read-only scope blocks arbitrary plugin execution namespaces');
connect_check(wp_count_posts()->publish===$post_count,'Read-only request made no content mutation');
connect_check(connect_rest('GET','/ideapress/v1/info')->get_status()===200,'Read-only connection retains ordinary authorized reads');
connect_check(connect_rest('POST','/ideapress/v1/connection/revoke',array('credential_uuid'=>$wire['credential_uuid']))->get_status()===403,'A connection cannot revoke another connection credential');
connect_check(connect_rest('POST','/ideapress/v1/connection/revoke',array('credential_uuid'=>$read_wire['credential_uuid']))->get_data()['revoked'],'Read-only credential can revoke itself');
connect_check(is_wp_error(wp_authenticate_application_password(null,$read_wire['username'],$read_wire['password'])),'Revoked credential fails actual WordPress authentication');
$fresh=$a;$fresh['connection_id']=wp_generate_uuid4();$fresh_result=IdeaPress_Connection::authorize($fresh,wp_create_nonce(IdeaPress_Connection::nonce_action($fresh)));connect_check($fresh_result['status']==='verified','A fresh grant works after the previous dedicated credentials are revoked');$wire=$sent[count($sent)-1]['body'];
connect_check(wp_authenticate_application_password(null,$wire['username'],$wire['password']) instanceof WP_User,'Deactivation fixture starts with a live owned credential');
update_option('ideapress_connection_fixture_uuid',$wire['credential_uuid'],false);
$unrelated=WP_Application_Passwords::create_new_application_password(1,array('name'=>'Unrelated fixture','app_id'=>wp_generate_uuid4()));IdeaPress_Connection::deactivate();
connect_check(is_wp_error(wp_authenticate_application_password(null,$wire['username'],$wire['password'])),'Normal Bridge deactivation revokes its scoped core passwords before scope hooks disappear');
connect_check(wp_authenticate_application_password(null,$wire['username'],$unrelated[0]) instanceof WP_User,'Deactivation preserves unrelated application passwords');
// Re-add metadata only for the non-REST guard test; the core password remains revoked.
add_option('ideapress_key_'.$wire['credential_uuid'],array('user_id'=>1,'connection_id'=>$fresh['connection_id'],'access'=>'manage'),'',false);
unset($GLOBALS['ideapress_connection_auth']);echo "WORDPRESS_CONNECTION_PASSED\n";
