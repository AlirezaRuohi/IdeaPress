<?php
if (!defined('ABSPATH')) { exit; }
/** Native storage and execution. PHP is privileged site code, not a sandbox. */
final class IdeaPress_Snippets {
    const TYPE = 'ideapress_snippet';
    private static $running = array();
    private static $booted = false;
    private static $hook_booted=false;
    private static $runtime_items=null;
    private static $recovery_registered=false;
    public static function register() {
        register_post_type(self::TYPE,array('public'=>false,'show_ui'=>false,'supports'=>array('title','revisions'),'can_export'=>false,'rewrite'=>false));
        register_post_type('ideapress_snapshot',array('public'=>false,'show_ui'=>false,'supports'=>array(),'can_export'=>false,'rewrite'=>false));
    }
    public static function allowed() {
        return IdeaPress_Bridge::allowed()===true && current_user_can('unfiltered_html');
    }
    private static function guard($fn) {
        try { if(!self::allowed())throw new RuntimeException('Administrator and unfiltered_html permissions required.',403);return $fn(); }
        catch(Throwable $e){return new WP_Error('ideapress_snippet',$e->getMessage(),array('status'=>in_array($e->getCode(),array(400,403,404,503),true)?$e->getCode():409));}
    }
    private static function mutate($r,$fn) {
        return self::guard(function()use($fn){
            if(!add_option('ideapress_native_snippet_lock',time(),'',false))throw new RuntimeException('Another snippet change is running. Inspect its result before clearing a stale lock.');
            try{return $fn();}finally{delete_option('ideapress_native_snippet_lock');}
        });
    }
    private static function state($id,$backups=true) {
        $p=get_post($id);
        if(!$p||$p->post_type!==self::TYPE||$p->post_status==='trash')throw new RuntimeException('Native IdeaPress snippet not found.',404);
        $d=json_decode($p->post_content,true,32,JSON_THROW_ON_ERROR);
        $d=array('id'=>(int)$id,'title'=>$p->post_title,'code_type'=>$d['code_type'],'code'=>$d['code'],'location'=>$d['location'],'priority'=>$d['priority']??20,'active'=>$p->post_status==='publish');
        if($d['location']==='php_hook'){$stored=json_decode($p->post_content,true);$d=array_merge($d,self::hook_config($stored));}
        $origin=get_post_meta($id,'_ideapress_wpcode_source',true);if(is_array($origin))$d['source_wpcode']=array('id'=>absint($origin['id']??0),'fingerprint'=>substr((string)($origin['fingerprint']??''),0,64),'source_hash'=>substr((string)($origin['hash']??''),0,64));
        $d['hash']=hash('sha256',wp_json_encode($d));$d['last_error']=get_post_meta($id,'_ideapress_snippet_error',true);$d['created_by_ideapress']=true;$d['health']=array('telemetry_enabled'=>defined('IDEAPRESS_SNIPPET_TELEMETRY')&&IDEAPRESS_SNIPPET_TELEMETRY,'last_execution'=>get_post_meta($id,'_ideapress_snippet_execution',true)?:null,'last_smoke'=>get_post_meta($id,'_ideapress_snippet_smoke',true)?:null);
        if($backups){$d['backups']=array();foreach(get_posts(array('post_type'=>array('revision','ideapress_snapshot'),'post_status'=>'inherit','post_parent'=>$id,'posts_per_page'=>20,'meta_key'=>'_ideapress_native_backup','meta_value'=>1)) as $b)$d['backups'][]=array('id'=>$b->ID,'created'=>$b->post_date_gmt);}
        return $d;
    }
    private static function checked($r){$s=self::state(absint($r['id']));if(!is_string($r['base_hash'])||!hash_equals($s['hash'],$r['base_hash']))throw new RuntimeException('Snippet changed; read it again.');return $s;}
    private static function locations_map(){return array('php'=>array('frontend_init','admin_init','php_hook'),'css'=>array('frontend_head','frontend_footer','admin_head','admin_footer'),'js'=>array('frontend_head','frontend_footer','admin_head','admin_footer'),'html'=>array('frontend_head','frontend_footer','admin_head','admin_footer','shortcode'),'text'=>array('frontend_head','frontend_footer','shortcode'));}
    public static function locations(){return self::guard(function(){return array('locations'=>self::locations_map(),'php_contexts'=>array('frontend','admin','ajax','rest','cron','cli','xmlrpc'),'php_hook_arguments'=>'Action hooks only. Accepted positional arguments are available in $args. Emergency recovery pages skip custom hooks.','cache_actions'=>array_merge(array('object'),has_action('litespeed_purge_all')?array('litespeed'):array()),'php_allowed'=>self::php_allowed(),'disabled'=>defined('IDEAPRESS_DISABLE_SNIPPETS')&&IDEAPRESS_DISABLE_SNIPPETS,'recovery'=>'define("IDEAPRESS_DISABLE_SNIPPETS", true);');});}
    private static function php_allowed(){return !(defined('DISALLOW_FILE_MODS')&&DISALLOW_FILE_MODS)&&!(defined('IDEAPRESS_DISABLE_PHP_SNIPPETS')&&IDEAPRESS_DISABLE_PHP_SNIPPETS)&&current_user_can('edit_plugins');}
    public static function listing($r){return self::guard(function()use($r){$page=max(1,(int)$r['page']);$out=array();foreach(get_posts(array('post_type'=>self::TYPE,'post_status'=>array('draft','publish'),'posts_per_page'=>20,'paged'=>$page,'s'=>sanitize_text_field((string)$r['search']))) as $p){$s=self::state($p->ID,false);unset($s['code']);$out[]=$s;}return array('items'=>$out,'page'=>$page,'next_page'=>count($out)===20?$page+1:null,'independent_of_wpcode'=>true);});}
    public static function read($r){return self::guard(function()use($r){return self::state(absint($r['id']));});}
    public static function validate($d){
        $type=$d['code_type']??'';$code=$d['code']??null;$location=$d['location']??'';$map=self::locations_map();
        if(!isset($map[$type])||!in_array($location,$map[$type],true)||!is_string($code)||strlen($code)>200000||empty($d['title'])||strlen($d['title'])>800)throw new RuntimeException('Invalid title, code type, insertion location or size.',400);
        if($type==='php'){
            if(!self::php_allowed())throw new RuntimeException('Host policy or edit_plugins permission disables PHP snippets.',403);
            $code=preg_replace('/^\s*<\?php\s*/','',$code);
            foreach(token_get_all('<?php '.$code,TOKEN_PARSE) as $t)if(is_array($t)&&in_array($t[0],array(T_CLOSE_TAG,T_INLINE_HTML,T_EXIT),true))throw new RuntimeException('PHP snippets must not close PHP or exit the request.',400);
        }
        $priority=$d['priority']??20;if((!is_int($priority)&&!(is_string($priority)&&ctype_digit($priority)))||(int)$priority<1||(int)$priority>100)throw new RuntimeException('Priority must be 1 to 100.',400);return array_merge(array('code_type'=>$type,'code'=>$code,'location'=>$location,'priority'=>(int)$priority),$location==='php_hook'?self::hook_config($d):array());
    }
    private static function backup($s){$id=wp_insert_post(wp_slash(array('post_type'=>'ideapress_snapshot','post_status'=>'inherit','post_parent'=>$s['id'],'post_title'=>'IdeaPress native snippet backup','post_content'=>wp_json_encode($s),'post_author'=>get_current_user_id())),true);if(!$id||is_wp_error($id))throw new RuntimeException('Could not save previous snippet version.');update_metadata('post',$id,'_ideapress_native_backup',1);return $id;}
    public static function save($r){return self::mutate($r,function()use($r){return self::save_unlocked($r);});}
    public static function save_unlocked($r){
        $id=absint($r['id']);$before=$id?self::checked($r):null;$d=$r->get_params();
        if($r['revision_id']){$p=get_post(absint($r['revision_id']));if(!$id||!$p||(int)$p->post_parent!==$id||!get_post_meta($p->ID,'_ideapress_native_backup',true))throw new RuntimeException('Backup does not belong to this native snippet.');$d=json_decode($p->post_content,true,32,JSON_THROW_ON_ERROR);}
        $d['priority']=$d['priority']??($before['priority']??20);$data=self::validate($d);$backup=$id?self::backup($before):null;
        $saved=wp_insert_post(wp_slash(array('ID'=>$id,'post_type'=>self::TYPE,'post_status'=>'draft','post_title'=>sanitize_text_field($d['title']),'post_content'=>wp_json_encode($data),'post_author'=>get_current_user_id())),true);
        if(!$saved||is_wp_error($saved))throw new RuntimeException('Snippet was not saved.');delete_post_meta($saved,'_ideapress_snippet_error');self::sync_hooks();
        return array('snippet'=>self::state($saved),'backup_revision_id'=>$backup,'notice'=>'Saved inactive in IdeaPress. Activate separately after review.');
    }
    public static function status($r){return self::mutate($r,function()use($r){return self::status_unlocked($r);});}
    public static function status_unlocked($r){
        $s=self::checked($r);$active=$r['active']===true;
        if($active&&!$s['active']&&count(get_posts(array('post_type'=>self::TYPE,'post_status'=>'publish','posts_per_page'=>100,'fields'=>'ids')))>=100)throw new RuntimeException('At most 100 active native snippets are supported.');
        if($active){require_once __DIR__.'/class-ideapress-migration.php';IdeaPress_Migration::assert_source_stopped($s['id']);if($r['backup_confirmed']!==true)throw new RuntimeException('Confirm a current database/files backup before activation.');if(defined('IDEAPRESS_DISABLE_SNIPPETS')&&IDEAPRESS_DISABLE_SNIPPETS)throw new RuntimeException('Native snippets are disabled by the recovery constant.',403);self::validate($s);}
        $backup=self::backup($s);
        if($active)update_option('ideapress_native_snippets_enabled',1,false);
        $result=wp_update_post(array('ID'=>$s['id'],'post_status'=>$active?'publish':'draft'),true);if(is_wp_error($result))throw new RuntimeException('Snippet state did not change.');
        self::sync_hooks();if($active)delete_post_meta($s['id'],'_ideapress_snippet_error');return array('snippet'=>self::state($s['id']),'backup_revision_id'=>$backup);
    }
    public static function locked($r,$fn){return self::mutate($r,$fn);}
    public static function remove($r){return self::mutate($r,function()use($r){$s=self::checked($r);if($s['active'])throw new RuntimeException('Deactivate the snippet before trashing it.');if(!wp_trash_post($s['id']))throw new RuntimeException('Snippet could not be trashed.');return array('id'=>$s['id'],'trashed'=>true);});}
    public static function preview($r){return IdeaPress_Publish::preview($r);}
    public static function deploy($r){return IdeaPress_Publish::deploy($r);}
    public static function release_status($r){return IdeaPress_Publish::status($r);}
    public static function routes(){
        foreach(array('/snippets/preview'=>array('POST'=>'preview'),'/snippets/deploy'=>array('POST'=>'deploy'),'/snippet-release'=>array('GET'=>'release_status'),'/snippets'=>array('GET'=>'listing','POST'=>'save'),'/snippet-locations'=>array('GET'=>'locations'),'/snippets/(?P<id>\d+)'=>array('GET'=>'read','DELETE'=>'remove'),'/snippets/(?P<id>\d+)/status'=>array('POST'=>'status')) as $path=>$methods){$handlers=array();foreach($methods as $m=>$cb)$handlers[]=array('methods'=>$m,'callback'=>array(__CLASS__,$cb),'permission_callback'=>array(__CLASS__,'allowed'));register_rest_route(IdeaPress_Bridge::NS,$path,$handlers);}
    }
    private static function disable($id,$message){global $wpdb;/* Recovery must not re-filter code as an anonymous visitor or invoke save hooks. */$wpdb->update($wpdb->posts,array('post_status'=>'draft'),array('ID'=>(int)$id,'post_type'=>self::TYPE));clean_post_cache($id);update_post_meta($id,'_ideapress_snippet_error',substr($message,0,1000));unset(self::$running[$id]);self::sync_hooks();}
    private static function execute($s,$args=array()){
        $id=$s['id'];$type=$s['code_type'];$code=$s['code'];$execution_ok=true;$started=microtime(true);
        if($type==='php'){
            self::$running[$id]=true;$level=ob_get_level();ob_start();
            try{(static function($source,$args){eval($source);})($code,$args);$out=ob_get_clean();unset(self::$running[$id]);echo $out;}
            catch(Throwable $e){$execution_ok=false;while(ob_get_level()>$level)ob_end_clean();self::disable($id,$e->getMessage());if(!empty($GLOBALS['ideapress_verified_probe']))IdeaPress_Publish::observe_native($id,$code,'failed');}
        }elseif($type==='css'){echo '<style id="ideapress-snippet-'.(int)$id.'">'.str_ireplace('</style','<\\/style',$code).'</style>';}
        elseif($type==='js'){echo '<script id="ideapress-snippet-'.(int)$id.'">'.str_ireplace('</script','<\\/script',$code).'</script>';}
        elseif($type==='text'){echo esc_html($code);}else{echo $code;}
        if($execution_ok&&!empty($GLOBALS['ideapress_verified_probe']))IdeaPress_Publish::observe_native($id,$code,'executed');
        if(defined('IDEAPRESS_SNIPPET_TELEMETRY')&&IDEAPRESS_SNIPPET_TELEMETRY){$last=get_post_meta($id,'_ideapress_snippet_execution',true);if(!$last||($last['at']??0)<time()-300)update_post_meta($id,'_ideapress_snippet_execution',array('at'=>time(),'duration_ms'=>round((microtime(true)-$started)*1000,2),'ok'=>!get_post_meta($id,'_ideapress_snippet_error',true)));}
    }
    private static function hook_config($d){
        $hook=$d['hook']??'';$contexts=$d['contexts']??array();$accepted=$d['accepted_args']??0;
        if(!is_string($hook)||!preg_match('/^[a-zA-Z][a-zA-Z0-9_\/-]{0,99}$/D',$hook)||in_array($hook,array('all','shutdown','muplugins_loaded'),true)||!is_array($contexts)||!$contexts||count($contexts)>7||array_diff($contexts,array('frontend','admin','ajax','rest','cron','cli','xmlrpc'))||!is_int($accepted)||$accepted<0||$accepted>10)throw new RuntimeException('Use an explicit action hook, request contexts and 0 to 10 accepted arguments.',400);
        return array('hook'=>$hook,'contexts'=>array_values(array_unique($contexts)),'accepted_args'=>$accepted);
    }
    private static function sync_hooks(){self::$runtime_items=null;global $wpdb;$found=$wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type=%s AND post_status='publish' AND post_content LIKE %s LIMIT 1",self::TYPE,'%"location":"php_hook"%'));update_option('ideapress_hook_snippets_enabled',$found?1:0,false);}
    private static function active_items(){if(self::$runtime_items===null)self::$runtime_items=get_posts(array('post_type'=>self::TYPE,'post_status'=>'publish','posts_per_page'=>100,'orderby'=>'ID','order'=>'ASC','suppress_filters'=>true,'update_post_meta_cache'=>false,'update_post_term_cache'=>false));return self::$runtime_items;}
    private static function recovery(){if(self::$recovery_registered)return;self::$recovery_registered=true;register_shutdown_function(function(){foreach(array_keys(self::$running) as $id)self::disable($id,'PHP execution did not finish. Disabled automatically; inspect the code and server log.');});}
    public static function request_context(){
        if(defined('WP_CLI')&&WP_CLI)return 'cli';if(defined('XMLRPC_REQUEST')&&XMLRPC_REQUEST)return 'xmlrpc';if(wp_doing_cron())return 'cron';if(wp_doing_ajax())return 'ajax';
        $path=wp_parse_url($_SERVER['REQUEST_URI']??'/',PHP_URL_PATH);$prefix=wp_parse_url(site_url(),PHP_URL_PATH).'/'.rest_get_url_prefix();
        if(defined('REST_REQUEST')&&REST_REQUEST||isset($_GET['rest_route'])||$path===$prefix||strpos((string)$path,$prefix.'/')===0||strpos((string)$path,'/index.php/'.rest_get_url_prefix().'/')!==false)return 'rest';return is_admin()?'admin':'frontend';
    }
    public static function hook_runtime(){
        if(self::$hook_booted||!get_option('ideapress_hook_snippets_enabled',false))return;self::$hook_booted=true;
        if(defined('IDEAPRESS_DISABLE_SNIPPETS')&&IDEAPRESS_DISABLE_SNIPPETS||defined('IDEAPRESS_DISABLE_PHP_SNIPPETS')&&IDEAPRESS_DISABLE_PHP_SNIPPETS||defined('DISALLOW_FILE_MODS')&&DISALLOW_FILE_MODS)return;
        if(is_admin()&&in_array($_GET['page']??'',array('ideapress-snippets','ideapress','ideapress-connect'),true))return;
        self::recovery();$context=self::request_context();
        foreach(self::active_items() as $p){
            try{$d=json_decode($p->post_content,true,32,JSON_THROW_ON_ERROR);if(($d['location']??'')!=='php_hook')continue;if(($d['code_type']??'')!=='php'||!is_string($d['code']??null)||strlen($d['code'])>200000)throw new RuntimeException('Invalid PHP hook data.');$h=self::hook_config($d);if(!in_array($context,$h['contexts'],true))continue;$s=array_merge($d,array('id'=>$p->ID));
                if(!empty($GLOBALS['ideapress_verified_probe']))IdeaPress_Publish::observe_native($s['id'],$s['code'],'registered');
                add_action($h['hook'],function(...$args)use($s){if(get_post_status($s['id'])==='publish')self::execute($s,$args);},min(100,max(1,(int)($d['priority']??20))),$h['accepted_args']);
            }catch(Throwable $e){self::disable($p->ID,'Invalid stored PHP hook definition.');}
        }
    }
    public static function runtime(){
        if(self::$booted||defined('IDEAPRESS_DISABLE_SNIPPETS')&&IDEAPRESS_DISABLE_SNIPPETS)return;self::$booted=true;
        if(defined('REST_REQUEST')&&REST_REQUEST||wp_doing_ajax()||wp_doing_cron()||defined('WP_CLI')&&WP_CLI)return;
        // Keep the recovery screen reachable even after an admin snippet fails.
        if(is_admin()&&isset($_GET['page'])&&$_GET['page']==='ideapress-snippets')return;
        self::recovery();
        $items=self::active_items();
        $shortcodes=array();
        foreach($items as $p){try{$d=json_decode($p->post_content,true,32,JSON_THROW_ON_ERROR);$map=self::locations_map();if(!isset($d['code_type'],$d['code'],$d['location'])||!is_string($d['code'])||strlen($d['code'])>200000||!isset($map[$d['code_type']])||!in_array($d['location'],$map[$d['code_type']],true))throw new RuntimeException('Invalid native snippet data.');$s=array('id'=>$p->ID,'code_type'=>$d['code_type'],'code'=>$d['code'],'location'=>$d['location'],'priority'=>min(100,max(1,(int)($d['priority']??20))));}catch(Throwable $e){self::disable($p->ID,'Invalid stored snippet data; inspect its saved version.');continue;}$loc=$s['location'];if($loc==='php_hook')continue;
            if($s['code_type']==='php'&&((defined('IDEAPRESS_DISABLE_PHP_SNIPPETS')&&IDEAPRESS_DISABLE_PHP_SNIPPETS)||(defined('DISALLOW_FILE_MODS')&&DISALLOW_FILE_MODS)))continue;
            if($loc==='shortcode'){$shortcodes[$s['id']]=$s;continue;}
            $admin=strpos($loc,'admin_')===0;if($admin!==is_admin())continue;
            if(!empty($GLOBALS['ideapress_verified_probe']))IdeaPress_Publish::observe_native($s['id'],$s['code'],'registered');
            if(substr($loc,-5)==='_init'){self::execute($s);continue;}
            $hook=str_replace('frontend_','wp_',$loc);add_action($hook,function()use($s){self::execute($s);},$s['priority']);
        }
        add_shortcode('ideapress_snippet',function($a)use($shortcodes){$id=absint($a['id']??0);if(!isset($shortcodes[$id]))return '';ob_start();self::execute($shortcodes[$id]);return ob_get_clean();});
    }
    public static function admin_menu(){add_submenu_page('tools.php',esc_html__('Code snippets', 'ideapress'),esc_html__('Code snippets', 'ideapress'),'manage_options','ideapress-snippets',array(__CLASS__,'admin_page'));}
    public static function admin_page(){
        if(!self::allowed()){wp_die('Administrator and unfiltered_html permissions required.');}
        $message='';$result=null;
        if($_SERVER['REQUEST_METHOD']==='POST'){
            check_admin_referer('ideapress_native_snippet');$r=new WP_REST_Request('POST');$input=wp_unslash($_POST);if(($input['location']??'')==='php_hook'){$input['contexts']=array_filter(array_map('trim',explode(',',(string)($input['contexts']??''))));$input['accepted_args']=(int)($input['accepted_args']??0);}foreach($input as $key=>$value)$r->set_param($key,$value);
            $r->set_param('active',isset($input['action_name'])&&$input['action_name']==='activate');$r->set_param('backup_confirmed',isset($input['backup_confirmed']));
            $action=$input['action_name']??'save';$dirty=false;
            if($action==='activate'){$stored=self::read(array('id'=>absint($input['id']??0)));if(!is_wp_error($stored)){foreach(array('title','code','code_type','location') as $key)if(($input[$key]??'')!==$stored[$key])$dirty=true;if(isset($input['priority'])&&(int)$input['priority']!==$stored['priority'])$dirty=true;if($stored['location']==='php_hook')foreach(array('hook','contexts','accepted_args') as $key)if(($input[$key]??null)!==$stored[$key])$dirty=true;if(!empty($input['revision_id']))$dirty=true;}}
            $result=$dirty?new WP_Error('ideapress_unsaved','Save changes inactive and review the saved version before activating.'):($action==='save'?self::save($r):($action==='delete'?self::remove($r):self::status($r)));$message=is_wp_error($result)?$result->get_error_message():esc_html__('Snippet saved.', 'ideapress');
        }
        $id=absint($_GET['snippet']??0);$s=$id?self::read(array('id'=>$id)):array('title'=>'','code'=>'','code_type'=>'css','location'=>'frontend_head','priority'=>20,'hash'=>'');
        if(is_wp_error($s)){$message=$s->get_error_message();$s=array('title'=>'','code'=>'','code_type'=>'css','location'=>'frontend_head','priority'=>20,'hash'=>'');$id=0;}
        echo '<div class="wrap"><h1>' . esc_html__('Code snippets', 'ideapress') . '</h1><p>Native PHP, CSS, JavaScript, HTML and text. Saves are inactive; edits create backups. Activate uses the saved code; save and review changes first. WPCode is not required.</p><p>Recovery in wp-config.php: <code>define("IDEAPRESS_DISABLE_SNIPPETS", true);</code></p>';
        if($message)echo '<div class="notice notice-info"><p>'.esc_html($message).'</p></div>';
        $r=new WP_REST_Request('GET');$r->set_param('page',max(1,absint($_GET['paged']??1)));$list=self::listing($r);
        foreach($list['items'] as $item)echo '<p><a href="'.esc_url(admin_url('tools.php?page=ideapress-snippets&snippet='.$item['id'])).'">'.esc_html($item['title']).'</a> — '.esc_html($item['code_type']).' — '.($item['active']?esc_html__('Active'):esc_html__('Inactive')).($item['last_error']?' — '.esc_html($item['last_error']):'').'</p>';
        if($list['next_page'])echo '<a href="'.esc_url(admin_url('tools.php?page=ideapress-snippets&paged='.$list['next_page'])).'">' . esc_html__('Next page') . '</a>';
        echo '<p><a href="'.esc_url(admin_url('tools.php?page=ideapress-snippets')).'">' . esc_html__('New snippet', 'ideapress') . '</a></p><form method="post">';wp_nonce_field('ideapress_native_snippet');
        echo '<input type="hidden" name="id" value="'.(int)$id.'"><input type="hidden" name="base_hash" value="'.esc_attr($s['hash']).'"><p><label>' . esc_html__('Title') . ' <input name="title" required maxlength="200" value="'.esc_attr($s['title']).'"></label></p><p><label>' . esc_html__('Type') . ' <select name="code_type">';
        foreach(self::locations_map() as $type=>$locations)echo '<option '.selected($type,$s['code_type'],false).'>'.esc_html($type).'</option>';
        echo '</select></label> <label>' . esc_html__('Location') . ' <select name="location">';foreach(array_unique(array_merge(...array_values(self::locations_map()))) as $loc)echo '<option '.selected($loc,$s['location'],false).'>'.esc_html($loc).'</option>';
        echo '</select></label> <label>' . esc_html__('Priority') . ' <input type="number" name="priority" min="1" max="100" value="'.(int)($s['priority']??20).'"></label></p><textarea name="code" rows="16" style="width:100%;font-family:monospace" maxlength="200000" dir="ltr">'.esc_textarea($s['code']).'</textarea><p><button class="button button-primary" name="action_name" value="save">' . esc_html__('Save inactive', 'ideapress') . '</button></p>';
        echo '<p>PHP action hooks only: <label>' . esc_html__('Hook') . ' <input name="hook" value="'.esc_attr($s['hook']??'init').'"></label> <label>Contexts (comma separated) <input name="contexts" value="'.esc_attr(implode(',',$s['contexts']??array('frontend'))).'"></label> <label>Accepted arguments <input name="accepted_args" type="number" min="0" max="10" value="'.(int)($s['accepted_args']??0).'"></label>. Arguments are available in <code>$args</code>; non-frontend contexts require staging tests.</p>';
        if($id){echo '<p><label><input type="checkbox" name="backup_confirmed"> ' . esc_html__('I reviewed this code and have a current database and file backup.', 'ideapress') . '</label></p><p><button class="button" name="action_name" value="activate">' . esc_html__('Activate') . '</button> <button class="button" name="action_name" value="deactivate">' . esc_html__('Deactivate') . '</button> <button class="button" name="action_name" value="delete">' . esc_html__('Trash inactive snippet', 'ideapress') . '</button></p>';if(!empty($s['backups'])){echo '<label>' . esc_html__('Previous version', 'ideapress') . ' <select name="revision_id"><option value="">' . esc_html__('Current code', 'ideapress') . '</option>';foreach($s['backups'] as $b)echo '<option value="'.(int)$b['id'].'">'.esc_html($b['created']).' (#'.(int)$b['id'].')</option>';echo '</select></label><p>' . esc_html__('Select a version and Save inactive to restore it.', 'ideapress') . '</p>';}}
        echo '</form></div>';
    }
}
