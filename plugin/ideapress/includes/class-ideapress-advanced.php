<?php
if (!defined('ABSPATH')) { exit; }
require_once __DIR__ . '/class-ideapress-elementor.php';
require_once __DIR__ . '/class-ideapress-wpcode.php';
require_once __DIR__ . '/class-ideapress-cli.php';
require_once __DIR__ . '/class-ideapress-operations.php';
require_once __DIR__ . '/class-ideapress-content.php';
require_once __DIR__ . '/class-ideapress-commerce.php';
require_once __DIR__ . '/class-ideapress-migration.php';
require_once __DIR__ . '/class-ideapress-inspect.php';
require_once __DIR__ . '/class-ideapress-upload.php';

final class IdeaPress_Advanced {
    public static function routes() {
        $routes=array(
            '/inventory'=>array('GET'=>'inventory'), '/updates'=>array('POST'=>'refresh_updates'),
            '/extensions'=>array('POST'=>'extension'), '/core'=>array('POST'=>'core_update'),
            '/rest-routes'=>array('GET'=>'rest_routes'), '/rest'=>array('GET'=>'rest_read','POST'=>'rest_write'),
            '/wp-operations'=>array('GET'=>'operation_status','POST'=>'operation_run'),
            '/cli'=>array('GET'=>'cli_status','POST'=>'cli'), '/cli-read'=>array('POST'=>'cli_read'), '/maintenance'=>array('POST'=>'maintenance'),
            '/abilities'=>array('GET'=>'abilities','POST'=>'ability'), '/diagnostics'=>array('GET'=>'diagnostics'),
            '/ability-schema'=>array('GET'=>'ability_schema'),
        );
        foreach ($routes as $path=>$methods) {
            $handlers=array(); foreach ($methods as $method=>$callback) { $handlers[]=array('methods'=>$method,'callback'=>array(__CLASS__,$callback),'permission_callback'=>array('IdeaPress_Bridge','allowed')); }
            register_rest_route(IdeaPress_Bridge::NS,$path,$handlers);
        }
        foreach (array('/elementor/(?P<id>\d+)'=>array('GET'=>'read','POST'=>'save'),'/elementor/(?P<id>\d+)/diagnose'=>array('GET'=>'diagnose'),'/elementor/(?P<id>\d+)/backups'=>array('GET'=>'backups'),'/elementor-widgets'=>array('GET'=>'widgets')) as $path=>$methods) {
            $handlers=array(); foreach ($methods as $method=>$callback) { $handlers[]=array('methods'=>$method,'callback'=>array('IdeaPress_Elementor',$callback),'permission_callback'=>array('IdeaPress_Bridge','allowed')); }
            register_rest_route(IdeaPress_Bridge::NS,$path,$handlers);
        }
        $more=array('/wpcode-migration'=>array('IdeaPress_Migration',array('GET'=>'inventory')),'/wpcode-migration/(?P<id>\d+)/plan'=>array('IdeaPress_Migration',array('POST'=>'plan')),'/wpcode-migration/(?P<id>\d+)'=>array('IdeaPress_Migration',array('GET'=>'plan','POST'=>'import')),'/content-source/(?P<id>\d+)'=>array('IdeaPress_Content',array('GET'=>'read','POST'=>'patch')),'/product/(?P<id>\d+)'=>array('IdeaPress_Commerce',array('GET'=>'read','POST'=>'patch')),'/wpcode'=>array('IdeaPress_WPCode',array('GET'=>'listing','POST'=>'save')),'/wpcode-locations'=>array('IdeaPress_WPCode',array('GET'=>'locations')),'/wpcode/(?P<id>\d+)'=>array('IdeaPress_WPCode',array('GET'=>'read','DELETE'=>'remove')),'/wpcode/(?P<id>\d+)/status'=>array('IdeaPress_WPCode',array('POST'=>'status')),'/outline'=>array('IdeaPress_Inspect',array('GET'=>'outline')),'/diagnose-site'=>array('IdeaPress_Inspect',array('GET'=>'diagnostics')),'/media-upload'=>array('IdeaPress_Upload',array('POST'=>'receive')),'/media-upload-status'=>array('IdeaPress_Upload',array('GET'=>'status')));
        foreach($more as $path=>$definition){$handlers=array();foreach($definition[1] as $method=>$callback)$handlers[]=array('methods'=>$method,'callback'=>array($definition[0],$callback),'permission_callback'=>array('IdeaPress_Bridge','allowed'));register_rest_route(IdeaPress_Bridge::NS,$path,$handlers);}
    }
    private static function run($callback) {
        try { return $callback(); } catch (Throwable $e) { return new WP_Error('ideapress_advanced',$e->getMessage(),array('status'=>in_array($e->getCode(),array(400,403,409,503),true)?$e->getCode():409)); }
    }
    private static function need($cap) { if (!current_user_can($cap)) { throw new RuntimeException('WordPress capability required: '.$cap,403); } }
    private static function backup($r) { if ($r->get_param('backup_confirmed')!==true) { throw new RuntimeException('Confirm a recent database/files backup in the owner approval panel.',409); } }
    private static function includes() {
        require_once ABSPATH.'wp-admin/includes/plugin.php'; require_once ABSPATH.'wp-admin/includes/update.php'; require_once ABSPATH.'wp-admin/includes/file.php'; require_once ABSPATH.'wp-admin/includes/theme.php';
    }
    public static function inventory() {
        return self::run(function () {
            self::includes(); $plugins=array(); $themes=array(); $pu=get_site_transient('update_plugins'); $tu=get_site_transient('update_themes');
            foreach (get_plugins() as $file=>$p) { $plugins[]=array('id'=>$file,'name'=>$p['Name'],'version'=>$p['Version'],'active'=>is_plugin_active($file),'update_version'=>isset($pu->response[$file]->new_version)?$pu->response[$file]->new_version:null); }
            foreach (wp_get_themes() as $slug=>$t) { $themes[]=array('id'=>$slug,'name'=>$t->get('Name'),'version'=>$t->get('Version'),'active'=>get_stylesheet()===$slug,'parent'=>get_template()===$slug&&get_stylesheet()!==$slug,'update_version'=>isset($tu->response[$slug]['new_version'])?$tu->response[$slug]['new_version']:null); }
            $core=array(); foreach (get_core_updates() ?: array() as $u) { if ($u->response==='upgrade') { $core[]=array('version'=>$u->current,'locale'=>$u->locale); } }
            return array('wordpress'=>get_bloginfo('version'),'plugins'=>$plugins,'themes'=>$themes,'core_updates'=>$core,'filesystem_method'=>get_filesystem_method(),'wp_cli'=>self::cli_status(),'elementor'=>defined('ELEMENTOR_VERSION')?ELEMENTOR_VERSION:null,'elementor_pro'=>defined('ELEMENTOR_PRO_VERSION')?ELEMENTOR_PRO_VERSION:null,'abilities'=>function_exists('wp_get_abilities'));
        });
    }
    public static function refresh_updates() {
        return self::run(function () { self::need('update_plugins'); self::includes(); wp_version_check(array(),true); wp_update_plugins(); wp_update_themes(); return self::inventory(); });
    }
    private static function upgraded($upgrader,$result) {
        if (is_wp_error($result)) { throw new RuntimeException($result->get_error_message()); }
        if (!$result) { $errors=$upgrader->skin->get_errors(); throw new RuntimeException(is_wp_error($errors)&&$errors->has_errors()?$errors->get_error_message():'Upgrade did not complete; inspect WordPress before retrying.'); }
    }
    public static function extension($r) {
        return self::run(function () use ($r) {
            self::includes(); self::backup($r); $kind=$r['kind']; $action=$r['action']; $item=(string)$r['item'];
            if (!in_array($kind,array('plugin','theme'),true) || !in_array($action,array('install','activate','deactivate','update','delete'),true)) { throw new RuntimeException('Unsupported extension action.',400); }
            if (!preg_match('~^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,200}$~D',$item) || strpos($item,'..')!==false || strpos($item,'//')!==false) { throw new RuntimeException('Invalid plugin/theme identifier.',400); }
            $cap=$action==='activate'||$action==='deactivate'?($kind==='plugin'?'activate_plugins':'switch_themes'):($action==='delete'?'delete_':($action==='install'?'install_':'update_')).($kind==='plugin'?'plugins':'themes'); self::need($cap);
            if($action!=='install' && ($kind==='plugin'?!isset(get_plugins()[$item]):!wp_get_theme($item)->exists())) { throw new RuntimeException('Select an installed plugin or theme.'); }
            if(in_array($action,array('install','update','delete'),true) && get_filesystem_method()!=='direct') { throw new RuntimeException('Direct filesystem access is required. Configure the host filesystem first.'); }
            if ($kind==='plugin' && $item===plugin_basename(dirname(__DIR__).'/ideapress.php') && in_array($action,array('deactivate','delete'),true)) { throw new RuntimeException('Disconnecting the bridge from its own request is refused. Use WordPress administration.'); }
            if ($action==='activate') {
                if ($kind==='plugin') { $result=activate_plugin($item); if (is_wp_error($result)) { throw new RuntimeException($result->get_error_message()); } }
                else { $theme=wp_get_theme($item); if (!$theme->exists() || $theme->errors()) { throw new RuntimeException('Theme is missing or invalid.'); } update_option(IdeaPress_Bridge::PREVIOUS,get_stylesheet(),false); switch_theme($item); }
            } elseif ($action==='deactivate') {
                if ($kind!=='plugin' || !isset(get_plugins()[$item])) { throw new RuntimeException('Select an installed plugin.'); } deactivate_plugins($item);
            } elseif ($action==='delete') {
                if ($kind==='plugin') { if (is_plugin_active($item)) { throw new RuntimeException('Deactivate the plugin before deleting it.'); } $result=delete_plugins(array($item)); }
                else { if (in_array($item,array(get_stylesheet(),get_template()),true)) { throw new RuntimeException('Active or parent theme cannot be deleted.'); } $result=delete_theme($item); }
                if (is_wp_error($result) || !$result) { throw new RuntimeException(is_wp_error($result)?$result->get_error_message():'Delete failed.'); }
            } else {
                if (get_filesystem_method()!=='direct') { throw new RuntimeException('Direct filesystem access is required. Configure filesystem credentials on the host; none are accepted in chat.'); }
                require_once ABSPATH.'wp-admin/includes/class-wp-upgrader.php'; $skin=new WP_Ajax_Upgrader_Skin(); $upgrader=$kind==='plugin'?new Plugin_Upgrader($skin):new Theme_Upgrader($skin);
                if ($action==='install') {
                    if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D',$item)) { throw new RuntimeException('Use a WordPress.org directory slug.'); }
                    if ($kind==='plugin') { require_once ABSPATH.'wp-admin/includes/plugin-install.php'; $info=plugins_api('plugin_information',array('slug'=>$item,'fields'=>array('sections'=>false))); }
                    else { require_once ABSPATH.'wp-admin/includes/theme.php'; $info=themes_api('theme_information',array('slug'=>$item,'fields'=>array('sections'=>false))); }
                    if (is_wp_error($info) || empty($info->download_link) || strpos($info->download_link,'https://downloads.wordpress.org/')!==0) { throw new RuntimeException('Verified WordPress.org package unavailable.'); }
                    $result=$upgrader->install($info->download_link);
                } else {
                    $inventory=self::inventory(); if (is_wp_error($inventory)) { return $inventory; } $found=null;
                    foreach ($inventory[$kind==='plugin'?'plugins':'themes'] as $entry) { if ($entry['id']===$item) { $found=$entry; } }
                    if ($found && empty($found['update_version'])) {
                        if ($kind==='plugin') { wp_update_plugins(); } else { wp_update_themes(); }
                        $inventory=self::inventory(); if(is_wp_error($inventory)) { return $inventory; }
                        foreach($inventory[$kind==='plugin'?'plugins':'themes'] as $entry) { if($entry['id']===$item) { $found=$entry; } }
                    }
                    if (!$found || empty($r['target_version']) || $found['update_version']!==$r['target_version']) { throw new RuntimeException('Update offer changed or no target version was supplied. Refresh updates and propose again.'); }
                    $was_active=$kind==='plugin'&&is_plugin_active($item); $result=$upgrader->upgrade($item);
                    if ($kind==='plugin' && $was_active && $result && !is_wp_error($result)) { $reactivated=activate_plugin($item,'',false,true); if (is_wp_error($reactivated)) { throw new RuntimeException('Updated but reactivation failed: '.$reactivated->get_error_message()); } }
                }
                self::upgraded($upgrader,$result);
            }
            wp_clean_plugins_cache(false); wp_clean_themes_cache(false); return array('action'=>$action,'kind'=>$kind,'item'=>$item,'inventory'=>self::inventory());
        });
    }
    public static function core_update($r) {
        return self::run(function () use ($r) {
            self::need('update_core'); self::backup($r); self::includes();
            if (get_filesystem_method()!=='direct') { throw new RuntimeException('Direct filesystem access required.'); }
            $offer=null; foreach (get_core_updates() ?: array() as $u) { if ($u->response==='upgrade' && $u->current===$r['target_version'] && $u->locale===$r['locale']) { $offer=$u; } }
            if (!$offer) { throw new RuntimeException('Approved WordPress version/locale is no longer offered. Refresh and propose again.'); }
            require_once ABSPATH.'wp-admin/includes/class-wp-upgrader.php'; $upgrader=new Core_Upgrader(new WP_Ajax_Upgrader_Skin()); $result=$upgrader->upgrade($offer); self::upgraded($upgrader,$result);
            return array('updated'=>true,'version'=>$result,'inspect_before_retry'=>true);
        });
    }
    private static function rest_path($value) {
        if (!is_string($value) || strlen($value)>1000 || !preg_match('~^/[a-zA-Z0-9][a-zA-Z0-9_./-]*$~D',$value) || strpos($value,'..')!==false || strpos($value,'//')!==false || strpos($value,'/ideapress/')===0) { throw new RuntimeException('Use a local REST route without queries, encoding, or IdeaPress recursion.',400); }
        $allowed=defined('IDEAPRESS_REST_NAMESPACES')?IDEAPRESS_REST_NAMESPACES:'*';
        if ($allowed!=='*') {
            $ok=false; foreach (is_array($allowed)?$allowed:explode(',',$allowed) as $namespace) { $prefix='/'.trim($namespace,' /'); if ($value===$prefix || strpos($value,$prefix.'/')===0) { $ok=true; } }
            if (!$ok) { throw new RuntimeException('REST namespace is not enabled by IDEAPRESS_REST_NAMESPACES.',403); }
        }
        return $value;
    }
    private static function dispatch($r,$method) {
        return self::run(function () use ($r,$method) {
            $path=self::rest_path($r['route']); $params=$r->get_param('params') ?: array();
            if (!is_array($params) || strlen(wp_json_encode($params))>750000 || array_intersect(array_keys($params),array('_method','_jsonp','_envelope'))) { throw new RuntimeException('Invalid REST parameters.',400); }
            $inner=new WP_REST_Request($method,$path); foreach ($params as $k=>$v) { $inner->set_param($k,$v); }
            // Internal dispatch retains WordPress authentication and each route's permission callback.
            $result=rest_do_request($inner);
            if ($result->get_status()>=400) { $data=$result->get_data(); return new WP_Error('ideapress_rest','WordPress REST HTTP '.$result->get_status().': '.(isset($data['message'])?$data['message']:'Request refused'),array('status'=>$result->get_status())); }
            // Internal dispatch does not run the outer REST serving stage, where
            // WordPress normally applies _fields. Apply its native filter here
            // so custom/WooCommerce callbacks cannot inflate a selected response.
            if(isset($params['_fields']))$result=rest_filter_response_fields($result,rest_get_server(),$inner);
            return array('status'=>$result->get_status(),'data'=>$result->get_data());
        });
    }
    public static function rest_read($r) {
        $params=$r->get_param('params'); if (is_string($params)) { $decoded=json_decode($params,true); if (json_last_error()!==JSON_ERROR_NONE) { return new WP_Error('ideapress_params','Invalid JSON query parameters.',array('status'=>400)); } $r->set_param('params',$decoded); }
        return self::dispatch($r,'GET');
    }
    public static function rest_write($r) {
        if (!in_array($r['method'],array('POST','PUT','PATCH','DELETE'),true)) { return new WP_Error('ideapress_method','A mutating REST method is required.',array('status'=>400)); }
        return self::dispatch($r,$r['method']);
    }
    public static function rest_routes($r) {
        $out=array(); $offset=max(0,(int)$r['offset']); $prefix=(string)$r['prefix']; $all=rest_get_server()->get_routes();
        foreach ($all as $route=>$handlers) {
            if ($prefix && strpos($route,$prefix)!==0) { continue; } $methods=array();
            foreach ($handlers as $h) { if (isset($h['methods'])) { $methods=array_merge($methods,array_keys(array_filter($h['methods']))); } }
            $out[]=array('route'=>$route,'methods'=>array_values(array_unique($methods)));
        }
        return array('namespaces'=>rest_get_server()->get_namespaces(),'routes'=>array_slice($out,$offset,100),'next_offset'=>count($out)>$offset+100?$offset+100:null,'policy'=>defined('IDEAPRESS_REST_NAMESPACES')?IDEAPRESS_REST_NAMESPACES:'*');
    }
    public static function operation_status(){return IdeaPress_Operations::describe();}
    public static function operation_run($r){return IdeaPress_Operations::execute($r);}
    public static function cli_status() {
        return array_merge(IdeaPress_CLI::environment(),array('read_commands'=>self::cli_commands(true),'approved_write_commands'=>self::cli_commands(false),'write_commands_require_owner_approval'=>true,'emulated'=>IdeaPress_Operations::describe(),'emulated_available'=>true));
    }
    private static function cli_commands($read) {
        if($read)return array('cli info','term list','core version','core verify-checksums','plugin list','theme list','post list','post get','user list','role list','cap list','cron event list','rewrite list','option get');
        return defined('IDEAPRESS_WP_CLI_ALLOWED_COMMANDS')?IDEAPRESS_WP_CLI_ALLOWED_COMMANDS:array('plugin install','plugin update','plugin activate','plugin deactivate','plugin delete','theme install','theme update','theme activate','theme delete','post create','post update','post delete','post meta update','post meta delete','user create','user update','user delete','user set-role','user add-role','user remove-role','role create','role delete','cap add','cap remove','cron event run','cron event schedule','cron event delete','cache flush','cache delete','rewrite flush','rewrite structure','option update','option add','option delete','core update','core update-db','db check','db optimize','db repair','db query');
    }
    public static function cli_read($r) { return self::cli($r,true); }
    public static function cli($r,$read=false) {
        return self::run(function () use ($r,$read) {
            if(!$read)self::backup($r);
            $args=$r['args']; if (!is_array($args) || count($args)<1 || count($args)>50) { throw new RuntimeException('Use an argument list, not a shell command.',400); }
            foreach ($args as $arg) { if (!is_string($arg) || strlen($arg)>2000 || preg_match('/[\x00-\x1f]/',$arg) || preg_match('/^--(?:path|url|user|ssh|http|require|exec)(?:=|$)/',$arg) || substr($arg,0,1)==='@') { throw new RuntimeException('Unsafe WP-CLI argument or context override.',400); } }
            if (substr($args[0],0,1)==='-') { throw new RuntimeException('A WP-CLI command is required.',400); }
            $status=null;if($read){if(!in_array($r['engine']??'auto',array('auto','native','emulated'),true))throw new RuntimeException('Unknown CLI engine.',400);$status=self::cli_status();if(($r['engine']??'auto')==='emulated'||!$status['available']&&($r['engine']??'auto')!=='native')return IdeaPress_Operations::from_cli($args);}
            $permitted=false;foreach(self::cli_commands($read) as $allowed){$prefix=explode(' ',$allowed);if(array_slice($args,0,count($prefix))===$prefix){$permitted=true;break;}}
            if(!$permitted)throw new RuntimeException('This command is not in the host WP-CLI allowlist.',403);
            if($args[0]==='db'&&isset($args[1])&&$args[1]==='query'&&(!isset($args[2])||preg_match('/;|--|\/\*|\b(DROP|TRUNCATE|OUTFILE|DUMPFILE|LOAD_FILE|INFILE)\b/i',$args[2])))throw new RuntimeException('Unsafe SQL or multiple statements are refused.',403);
            $status=$status??self::cli_status();if(!$status['available'])throw new RuntimeException('WP-CLI is unavailable. '.implode(' ',$status['issues']),503);
            $binary=$status['binary'];$command=array();if($status['via_php'])$command[]=$status['php_binary'];
            $command[]=$binary; $command[]='--path='.ABSPATH; $command[]='--url='.home_url(); $command[]='--user='.get_current_user_id(); $command[]='--no-color'; $command=array_merge($command,$args);
            $pipes=array(); $process=proc_open($command,array(0=>array('pipe','r'),1=>array('pipe','w'),2=>array('pipe','w')),$pipes,ABSPATH,null,array('bypass_shell'=>true));
            if (!is_resource($process)) { throw new RuntimeException('Could not start WP-CLI.'); } fclose($pipes[0]); stream_set_blocking($pipes[1],false); stream_set_blocking($pipes[2],false);
            $stdout=''; $stderr=''; $start=microtime(true); $exit=-1;
            try {
                do { $stdout.=stream_get_contents($pipes[1]); $stderr.=stream_get_contents($pipes[2]); $state=proc_get_status($process);
                    if (strlen($stdout)+strlen($stderr)>1048576 || microtime(true)-$start>25) { proc_terminate($process,9); throw new RuntimeException('WP-CLI limit reached; inspect the site before retrying.'); }
                    if (!$state['running']) { $exit=$state['exitcode']; break; } usleep(20000);
                } while (true);
                $stdout.=stream_get_contents($pipes[1]); $stderr.=stream_get_contents($pipes[2]);
                if(strlen($stdout)+strlen($stderr)>1048576) { throw new RuntimeException('WP-CLI output exceeds 1 MB. Inspect the operation before retrying.'); }
            } finally { fclose($pipes[1]); fclose($pipes[2]); proc_close($process); }
            if ($exit!==0) { throw new RuntimeException('WP-CLI exited '.$exit.': '.substr($stderr,0,3000).substr($stdout,0,3000)); }
            return array('engine'=>'native','exit_code'=>$exit,'stdout'=>$stdout,'stderr'=>$stderr);
        });
    }
    public static function maintenance($r) {
        return self::run(function () use ($r) {
            switch ($r['action']) {
                case 'flush_object_cache': wp_cache_flush(); break;
                case 'flush_rewrite_rules': flush_rewrite_rules(false); break;
                case 'clear_elementor_css': if (!class_exists('Elementor\\Plugin')) { throw new RuntimeException('Elementor is not active.'); } \Elementor\Plugin::$instance->files_manager->clear_cache(); break;
                case 'clear_litespeed_cache': if (!has_action('litespeed_purge_all')) { throw new RuntimeException('LiteSpeed purge API is unavailable.'); } do_action('litespeed_purge_all'); break;
                default: throw new RuntimeException('Unknown maintenance action.',400);
            }
            return array('completed'=>true,'action'=>$r['action']);
        });
    }
    public static function abilities($r=null) {
        if (!function_exists('wp_get_abilities')) { return array('available'=>false,'abilities'=>array()); } $out=array();
        foreach (wp_get_abilities() as $ability) { $item=self::ability_details($ability);if($r&&$r->get_param('include_schemas')==='0'){unset($item['input_schema'],$item['output_schema']);}$out[]=$item; }
        return array('available'=>true,'abilities'=>$out);
    }
    public static function ability_schema($r) {
        return self::run(function()use($r){if(!function_exists('wp_get_ability'))throw new RuntimeException('WordPress Abilities API unavailable.',503);$ability=wp_get_ability((string)$r['name']);if(!$ability)throw new RuntimeException('Ability not registered.');return self::ability_details($ability);});
    }
    private static function ability_details($ability) {
        $meta=$ability->get_meta();$annotations=isset($meta['annotations'])&&is_array($meta['annotations'])?$meta['annotations']:array();
        $readonly=isset($annotations['readonly'],$annotations['destructive'])&&$annotations['readonly']===true&&$annotations['destructive']===false;
        $exposed=!empty($meta['show_in_rest']);$name=$ability->get_name();
        return array('name'=>$name,'label'=>$ability->get_label(),'description'=>$ability->get_description(),'input_schema'=>$ability->get_input_schema(),'output_schema'=>$ability->get_output_schema(),'annotations'=>$annotations,'show_in_rest'=>$exposed,'read_rest_route'=>$readonly&&$exposed?'/wp-abilities/v1/abilities/'.$name.'/run':null,'execution_policy'=>$readonly&&$exposed?'Use GET read_rest_api with params.input; native WordPress enforces permissions/schema. Other executions require owner-approved run_ability.':'Owner-approved run_ability; a name or description is not proof of read-only behavior.');
    }
    public static function ability($r) {
        return self::run(function () use ($r) {
            if (!function_exists('wp_get_ability')) { throw new RuntimeException('WordPress Abilities API is unavailable.',503); }
            $ability=wp_get_ability((string)$r['name']); if (!$ability) { throw new RuntimeException('Ability not registered.'); }
            return $ability->execute($r->get_param('input'));
        });
    }
    public static function diagnostics() {
        global $wpdb; return array('php_request_ms'=>round((microtime(true)-(isset($_SERVER['REQUEST_TIME_FLOAT'])?$_SERVER['REQUEST_TIME_FLOAT']:microtime(true)))*1000,2),'peak_memory_bytes'=>memory_get_peak_usage(true),'database_queries'=>isset($wpdb->num_queries)?$wpdb->num_queries:null,'scope'=>'This authenticated diagnostic request only; not page load time or plugin overhead.','wp_cli'=>self::cli_status(),'elementor_active'=>defined('ELEMENTOR_VERSION'),'abilities_available'=>function_exists('wp_get_abilities'));
    }
}
