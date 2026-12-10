<?php
if (!defined('ABSPATH')) { exit; }
/** Explicit human consent. Application passwords are sent only in a TLS server-to-server body. */
final class IdeaPress_Connection {
    public static function boot(){
        add_action('admin_menu',function(){add_submenu_page(null,'Connect IdeaPress','Connect IdeaPress','manage_options','ideapress-connect',array(__CLASS__,'page'));});
        add_action('rest_api_init',array(__CLASS__,'routes'));
        add_action('admin_init',array(__CLASS__,'admin_request'),1);
        add_action('wp_authenticate_application_password_errors',array(__CLASS__,'auth_errors'),10,4);
        add_action('application_password_did_authenticate',array(__CLASS__,'authenticated'),10,2);
        add_filter('rest_pre_dispatch',array(__CLASS__,'scope'),1,3);
    }
    public static function routes(){
        register_rest_route('ideapress/v1','/connect/info',array('methods'=>'GET','permission_callback'=>'__return_true','callback'=>array(__CLASS__,'discovery')));
        foreach(array('self'=>'GET','revoke'=>'POST') as $name=>$method)register_rest_route('ideapress/v1','/connection/'.$name,array('methods'=>$method,'permission_callback'=>array('IdeaPress_Bridge','allowed'),'callback'=>array(__CLASS__,$name==='self'?'identity':'revoke')));
    }
    public static function discovery(){return array('protocol'=>1,'bridge'=>IdeaPress_Bridge::VERSION,'site_url'=>untrailingslashit(site_url()),'application_passwords_available'=>wp_is_application_passwords_available(),'multisite'=>is_multisite());}
    private static function record($uuid){return get_option('ideapress_key_'.$uuid,false);}
    public static function auth_errors($error,$user,$item,$password){$r=self::record($item['uuid']);if($r&&((int)$r['user_id']!==(int)$user->ID||($item['app_id']??'')!==$r['connection_id']||!defined('REST_REQUEST')||!REST_REQUEST))$error->add('ideapress_rest_only','This IdeaPress credential binding or REST request is not permitted.');}
    public static function authenticated($user,$item){unset($GLOBALS['ideapress_connection_auth']);$r=self::record($item['uuid']);if($r&&(int)$r['user_id']===(int)$user->ID&&($item['app_id']??'')===$r['connection_id'])$GLOBALS['ideapress_connection_auth']=array_merge($r,array('credential_uuid'=>$item['uuid']));}
    public static function scope($result,$server,$request){
        $r=$GLOBALS['ideapress_connection_auth']??null;if(!$r)return $result;
        $route=$request->get_route();$method=$request->get_method();
        if($route==='/ideapress/v1/connection/revoke')return $result;
        if($r['access']==='read'&&$route!=='/'&&!preg_match('~^/(wp/v2|ideapress/v1|wc/v[123])(?:/|$)~',$route))return new WP_Error('ideapress_scope','This read-only connection permits core, IdeaPress and WooCommerce reads; arbitrary plugin execution routes are outside its scope.',array('status'=>403));
        if(preg_match('~^/wp/v2/users(?:/|$)~',$route)&&!in_array($method,array('GET','HEAD'),true))return new WP_Error('ideapress_scope','User and application-password mutations are outside this connection.',array('status'=>403));
        if($r['access']==='read'&&!in_array($method,array('GET','HEAD'),true)){
            $read_operation=false;if($route==='/ideapress/v1/wp-operations'&&!$request['write']){require_once __DIR__.'/class-ideapress-operations.php';$read_operation=in_array($request['operation'],IdeaPress_Operations::describe()['read_operations'],true);}
            $read_post=$method==='POST'&&(preg_match('~^/ideapress/v1/wpcode-migration/[0-9]+/plan$~',$route)||in_array($route,array('/ideapress/v1/cli-read','/ideapress/v1/snippets/preview'),true)||$read_operation);
            if(!$read_post)return new WP_Error('ideapress_read_only','This IdeaPress connection is read-only.',array('status'=>403));
        }
        return $result;
    }
    public static function identity(){return $GLOBALS['ideapress_connection_auth']??new WP_Error('ideapress_binding','Use the credential issued for this connection.',array('status'=>403));}
    public static function revoke($r){$current=$GLOBALS['ideapress_connection_auth']??null;if(!$current||$r['credential_uuid']!==$current['credential_uuid'])return new WP_Error('ideapress_binding','Only this connection credential can be revoked.',array('status'=>403));$ok=WP_Application_Passwords::delete_application_password($current['user_id'],$current['credential_uuid']);if(is_wp_error($ok))return $ok;return array('revoked'=>$ok===true);}
    public static function deactivate(){
        global $wpdb;
        // Normal deactivation must revoke plugin-scoped core credentials before the scope guard disappears.
        do{$names=$wpdb->get_col($wpdb->prepare("SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s LIMIT 100",$wpdb->esc_like('ideapress_key_').'%'));
            foreach($names as $name){$r=get_option($name);$uuid=substr($name,strlen('ideapress_key_'));$found=false;
                foreach(WP_Application_Passwords::get_user_application_passwords((int)$r['user_id']) as $item)if($item['uuid']===$uuid){$found=true;if(($item['app_id']??'')!==$r['connection_id'])wp_die('IdeaPress credential ownership does not match. Inspect it before disabling scope enforcement.');break;}
                if($found){$deleted=WP_Application_Passwords::delete_application_password((int)$r['user_id'],$uuid);if(is_wp_error($deleted)||!$deleted)wp_die('IdeaPress could not revoke its scoped credential. Revoke it in the WordPress profile before disabling the plugin.');}delete_option($name);
            }
        }while(count($names)===100);
    }
    public static function server_url($value){
        if(!is_string($value))throw new RuntimeException('Use a public HTTPS IdeaPress server origin.');$p=wp_parse_url($value);
        $host=strtolower(trim($p['host']??'','[]'));$ip=filter_var($host,FILTER_VALIDATE_IP);
        $private=$ip?!filter_var($host,FILTER_VALIDATE_IP,FILTER_FLAG_NO_PRIV_RANGE|FILTER_FLAG_NO_RES_RANGE):preg_match('/^[0-9.]+$/',$host);
        if(strpos($host,':')!==false&&!preg_match('/^[23][a-f0-9]{3}:/i',$host))$private=true;
        $path=$p['path']??'';$valid_path=in_array($path,array('','/'),true)||preg_match('~^/w/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/?$~iD',$path);
        if(!$p||($p['scheme']??'')!=='https'||array_intersect(array_keys($p),array('user','pass','query','fragment'))||isset($p['port'])&&$p['port']!==443||!$valid_path||$private||preg_match('/(^|\.)(localhost|local|internal|test|invalid)$/i',$host)||!wp_http_validate_url($value))throw new RuntimeException('Use a public HTTPS IdeaPress server origin; private addresses and redirects are not allowed.');
        return untrailingslashit($value);
    }
    public static function binding($input){
        foreach(array('connection_id','state','server','site_url','access') as $key)if(!isset($input[$key])||!is_string($input[$key]))throw new RuntimeException('Incomplete connection request.');
        if(!wp_is_uuid($input['connection_id'])||!preg_match('/^[A-Za-z0-9_-]{40,100}$/D',$input['state'])||!in_array($input['access'],array('read','manage'),true)||$input['site_url']!==untrailingslashit(site_url()))throw new RuntimeException('Connection identity does not match this WordPress installation.');
        return array('connection_id'=>$input['connection_id'],'state'=>$input['state'],'server'=>self::server_url($input['server']),'site_url'=>$input['site_url'],'access'=>$input['access']);
    }
    public static function nonce_action($a){return 'ideapress_connect:'.hash('sha256',wp_json_encode($a));}
    public static function admin_request(){
        if(($_GET['page']??'')!=='ideapress-connect')return;header('Referrer-Policy: no-referrer');nocache_headers();if(($_SERVER['REQUEST_METHOD']??'GET')!=='POST')return;
        try{$a=self::binding(wp_unslash($_REQUEST));$allowed=IdeaPress_Bridge::allowed();if(is_wp_error($allowed))throw new RuntimeException($allowed->get_error_message());$nonce=wp_unslash($_POST['_wpnonce']??'');
            if(!wp_verify_nonce($nonce,self::nonce_action($a)))throw new RuntimeException('Connection consent expired.');
            if(($_POST['decision']??'')==='approve')$result=self::authorize($a,$nonce);
            else{$binding=$a;unset($binding['server']);self::send($a,'/connect/cancel',$binding);$result=array('status'=>'cancelled');}
            $GLOBALS['ideapress_connection_result']=$result;
            if(!is_wp_error($result)&&in_array($result['status'],array('verified','cancelled'),true)){
                $host=wp_parse_url($a['server'],PHP_URL_HOST);add_filter('allowed_redirect_hosts',function($hosts)use($host){$hosts[]=$host;return $hosts;});
                wp_safe_redirect($a['server'].'/?connection='.rawurlencode($a['connection_id']).'#sites',303);exit;
            }
        }catch(Throwable $e){$GLOBALS['ideapress_connection_result']=new WP_Error('ideapress_connect_partial',$e->getMessage());}
    }
    private static function send($a,$path,$body){
        $r=wp_safe_remote_post($a['server'].$path,array('timeout'=>25,'redirection'=>0,'sslverify'=>true,'limit_response_size'=>65536,'headers'=>array('Content-Type'=>'application/json'),'body'=>wp_json_encode($body)));
        if(is_wp_error($r))throw new RuntimeException('Connection response is uncertain. No credential will be created or sent again automatically.');
        $status=wp_remote_retrieve_response_code($r);$data=json_decode(wp_remote_retrieve_body($r),true);
        if($status<200||$status>=300||!is_array($data))throw new RuntimeException('IdeaPress did not confirm this connection (HTTP '.(int)$status.'). Inspect its status; do not repeat the credential exchange.');return $data;
    }
    public static function authorize($input,$nonce){
        $a=self::binding($input);$allowed=IdeaPress_Bridge::allowed();if(is_wp_error($allowed))return $allowed;
        if(!wp_verify_nonce($nonce,self::nonce_action($a)))return new WP_Error('ideapress_nonce','Connection consent expired.',array('status'=>403));
        if(!wp_is_application_passwords_available_for_user(wp_get_current_user()))return new WP_Error('ideapress_passwords_disabled','Application Passwords are disabled for this account.',array('status'=>403));
        $key='ideapress_intent_'.hash('sha256',$a['server'].'|'.$a['connection_id']);$old=get_option($key,false);if($old)return array('status'=>$old['status'],'already_attempted'=>true,'credential_created'=>!empty($old['credential_uuid']),'notice'=>'This request is never issued twice. Inspect IdeaPress or revoke the dedicated credential before starting a new request.');
        foreach(WP_Application_Passwords::get_user_application_passwords(get_current_user_id()) as $item){
            $previous=self::record($item['uuid']);
            if(!$previous&&!empty($item['app_id']))$previous=get_option('ideapress_intent_'.hash('sha256',$a['server'].'|'.$item['app_id']),false);
            if($previous&&($previous['server']??'')===$a['server'])return new WP_Error('ideapress_existing_grant','An earlier credential for this server still exists. Resume that connection, or revoke its dedicated credential before creating another.',array('status'=>409));
        }
        if(!add_option($key,array('status'=>'authorizing','created'=>time()),'',false))return new WP_Error('ideapress_busy','Connection is already being processed.',array('status'=>409));
        $record=array('status'=>'authorizing','created'=>time(),'user_id'=>get_current_user_id(),'connection_id'=>$a['connection_id'],'server'=>$a['server'],'access'=>$a['access']);
        update_option($key,$record,false);
        try{
            $verified=self::send($a,'/connect/verify',array('connection_id'=>$a['connection_id'],'state'=>$a['state'],'site_url'=>$a['site_url'],'access'=>$a['access']));
            if(empty($verified['ready'])||empty($verified['exchange_token']))throw new RuntimeException('Intent is no longer ready. Resume or restart it from IdeaPress; no credential was created.');
            $created=WP_Application_Passwords::create_new_application_password(get_current_user_id(),array('name'=>'IdeaPress '.wp_parse_url($a['server'],PHP_URL_HOST).' '.substr($a['connection_id'],0,8),'app_id'=>$a['connection_id']));
            if(is_wp_error($created))throw new RuntimeException('WordPress could not issue the dedicated credential.');
            list($password,$item)=$created;$record['credential_uuid']=$item['uuid'];$record['status']='partial';update_option($key,$record,false);add_option('ideapress_key_'.$item['uuid'],$record,'',false);
            $reply=self::send($a,'/connect/complete',array('connection_id'=>$a['connection_id'],'exchange_token'=>$verified['exchange_token'],'site_url'=>$a['site_url'],'access'=>$a['access'],'username'=>wp_get_current_user()->user_login,'password'=>$password,'credential_uuid'=>$item['uuid'],'user_id'=>get_current_user_id()));
            $password=null;$record['status']=($reply['status']??'')==='verified'?'verified':'partial';update_option($key,$record,false);update_option('ideapress_key_'.$item['uuid'],$record,false);
            return array('status'=>$record['status'],'return_url'=>$a['server'].'/?connection='.rawurlencode($a['connection_id']).'#sites','credential_created'=>true,'notice'=>$record['status']==='verified'?'Site connected.':'Credential was issued; resume verification in IdeaPress without issuing another one.');
        }catch(Throwable $e){$record['status']='partial';update_option($key,$record,false);return new WP_Error('ideapress_connect_partial',$e->getMessage(),array('status'=>409));}
    }
    public static function landing(){
        if(!current_user_can('manage_options'))return;echo '<div class="wrap"><h1>IdeaPress</h1><p>' . esc_html__('Enter your IdeaPress server URL. Sign in to IdeaPress, then review the connection in WordPress.', 'ideapress') . '</p>';
        if(($_SERVER['REQUEST_METHOD']??'GET')==='POST'&&isset($_POST['ideapress_revoke'])){
            $uuid=sanitize_text_field(wp_unslash($_POST['ideapress_revoke']));check_admin_referer('ideapress_revoke:'.$uuid);$record=self::record($uuid);
            if($record&&(int)$record['user_id']===get_current_user_id()){$owned=false;foreach(WP_Application_Passwords::get_user_application_passwords(get_current_user_id()) as $item)if($item['uuid']===$uuid&&($item['app_id']??'')===$record['connection_id'])$owned=true;$deleted=$owned?WP_Application_Passwords::delete_application_password(get_current_user_id(),$uuid):false;if($deleted===true){$record['status']='revoked';update_option('ideapress_key_'.$uuid,$record,false);echo '<p>' . esc_html__('The WordPress credential was revoked. Disconnect the site in the IdeaPress dashboard to remove its stored connection.', 'ideapress') . '</p>';}else echo '<p>' . esc_html__('Revocation was not confirmed. Check your WordPress profile.', 'ideapress') . '</p>';}
        }
        if($_SERVER['REQUEST_METHOD']==='POST'&&($_POST['ideapress_start']??'')==='1'){
            check_admin_referer('ideapress_start');try{$server=self::server_url(wp_unslash($_POST['server']??''));$link=$server.'/?connect_site='.rawurlencode(untrailingslashit(site_url())).'#sites';echo '<p><a class="button button-primary" rel="noreferrer" href="'.esc_url($link).'">' . esc_html__('Continue in IdeaPress', 'ideapress') . '</a></p>';}catch(Throwable $e){echo '<p>'.esc_html($e->getMessage()).'</p>';}
        }
        echo '<form method="post">';wp_nonce_field('ideapress_start');echo '<input type="hidden" name="ideapress_start" value="1"><label>' . esc_html__('IdeaPress server HTTPS URL', 'ideapress') . ' <input name="server" type="url" required placeholder="https://your-ideapress.example" dir="ltr" value="'.esc_attr(defined('IDEAPRESS_SERVER_URL')?IDEAPRESS_SERVER_URL:'').'"></label> <button class="button button-primary">' . esc_html__('Connect to IdeaPress', 'ideapress') . '</button></form><p>' . esc_html__('Advanced alternative: ', 'ideapress') . '<a href="'.esc_url(get_edit_profile_url().'#application-passwords-section').'">' . esc_html__('Create or revoke an application password manually', 'ideapress') . '</a>' . esc_html__('. Keep your main WordPress password private.', 'ideapress') . '</p>';
        global $wpdb;$keys=$wpdb->get_col($wpdb->prepare("SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s ORDER BY option_id DESC LIMIT 100",$wpdb->esc_like('ideapress_key_').'%'));$live=array_column(WP_Application_Passwords::get_user_application_passwords(get_current_user_id()),'uuid');$shown=0;
        echo '<h2>' . esc_html__('WordPress credentials for this account', 'ideapress') . '</h2><p>' . esc_html__('Use the live status link to check whether the server can use the credential.', 'ideapress') . '</p>';
        foreach($keys as $key){$r=get_option($key);if((int)($r['user_id']??0)!==get_current_user_id()||++$shown>20)continue;$uuid=substr($key,strlen('ideapress_key_'));$active=in_array($uuid,$live,true);echo '<div><p><code>'.esc_html($r['server']??'').'</code> · '.($r['access']==='read'?esc_html__('Read only', 'ideapress'):esc_html__('Manage', 'ideapress')).' · '.($active?esc_html__('WordPress credential is active', 'ideapress'):esc_html__('WordPress credential was revoked', 'ideapress')).esc_html__(' · Latest status: ', 'ideapress').esc_html($r['status']??esc_html__('Unknown', 'ideapress')).'</p><a rel="noreferrer" href="'.esc_url(($r['server']??'').'/?connection='.rawurlencode($r['connection_id']).'#sites').'">' . esc_html__('Check live status in IdeaPress', 'ideapress') . '</a>';
            if($active){echo '<form method="post">';wp_nonce_field('ideapress_revoke:'.$uuid);echo '<button class="button" name="ideapress_revoke" value="'.esc_attr($uuid).'">' . esc_html__('Revoke this credential', 'ideapress') . '</button></form>';}echo '</div>';
        }echo '</div>';
    }
    public static function page(){
        $allowed=IdeaPress_Bridge::allowed();if(is_wp_error($allowed))wp_die(esc_html($allowed->get_error_message()));
        try{$a=self::binding(wp_unslash($_REQUEST));}catch(Throwable $e){wp_die(esc_html($e->getMessage()));}
        echo '<div class="wrap"><h1>' . esc_html__('Authorize IdeaPress connection', 'ideapress') . '</h1><p>' . esc_html__('Site: ', 'ideapress') . '<code>'.esc_html($a['site_url']).'</code></p><p>' . esc_html__('Destination server: ', 'ideapress') . '<code>'.esc_html($a['server']).'</code></p><p>' . esc_html__('WordPress account: ', 'ideapress') . '<strong>'.esc_html(wp_get_current_user()->display_name).'</strong></p><p>' . esc_html__('Access: ', 'ideapress') . '<strong>'.($a['access']==='read'?esc_html__('Read only. API changes are blocked.', 'ideapress'):esc_html__('Manage the site with this account’s permissions. Sensitive operations require separate approval in IdeaPress.', 'ideapress')).'</strong></p><p>' . esc_html__('WordPress will create a dedicated application password. Your main password stays private. Code publication and deletion require separate approval.', 'ideapress') . '</p>';
        if($_SERVER['REQUEST_METHOD']==='POST'){
            if(($_POST['decision']??'')==='approve'){$result=$GLOBALS['ideapress_connection_result']??self::authorize($a,wp_unslash($_POST['_wpnonce']??''));if(is_wp_error($result))echo '<p>'.esc_html($result->get_error_message()).'</p><p>' . esc_html__('Check or revoke the dedicated credential in your WordPress profile. Repeating this request will not issue a new credential.', 'ideapress') . '</p><a href="'.esc_url($a['server'].'/?connection='.rawurlencode($a['connection_id']).'#sites').'" rel="noreferrer">' . esc_html__('Return and check this request', 'ideapress') . '</a>';else{echo '<p>'.esc_html($result['notice']??$result['status']).'</p>';if(!empty($result['return_url']))echo '<a class="button button-primary" rel="noreferrer" href="'.esc_url($result['return_url']).'">' . esc_html__('Return to IdeaPress', 'ideapress') . '</a>';}}
            else{if(is_wp_error($GLOBALS['ideapress_connection_result']??null))echo '<p>'.esc_html($GLOBALS['ideapress_connection_result']->get_error_message()).'</p>';else echo '<p>' . esc_html__('Connection declined. No credential was created.', 'ideapress') . '</p>';}
        }else{
            echo '<form method="post">';foreach($a as $key=>$value)echo '<input type="hidden" name="'.esc_attr($key).'" value="'.esc_attr($value).'">';wp_nonce_field(self::nonce_action($a));echo '<button class="button button-primary" name="decision" value="approve">' . esc_html__('Allow connection', 'ideapress') . '</button> <button class="button" name="decision" value="decline">' . esc_html__('Cancel', 'ideapress') . '</button></form>';
        }echo '</div>';
    }
}
