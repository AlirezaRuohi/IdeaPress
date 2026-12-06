<?php
if (!defined('ABSPATH')) { exit; }

final class IdeaPress_Bridge {
    const VERSION = '1.0.0';
    const NS = 'ideapress/v1';
    const DRAFT = 'ideapress_draft';
    const PREVIOUS = 'ideapress_previous_theme';

    public static function boot() {
        add_action('rest_api_init', array(__CLASS__, 'routes'));
        add_action('admin_menu', function () {
            add_management_page('IdeaPress', 'IdeaPress', 'manage_options', 'ideapress', array(__CLASS__, 'admin'));
        });
        // Runs before setup_theme; preview is bound to a logged-in administrator.
        add_action('plugins_loaded', array(__CLASS__, 'preview'), 30);
    }
    public static function allowed() {
        if (!is_user_logged_in() || !current_user_can('edit_theme_options') || !current_user_can('manage_options')) {
            return new WP_Error('ideapress_forbidden', 'Administrator permission required.', array('status' => 403));
        }
        if (is_multisite()) { return new WP_Error('ideapress_multisite', 'This release supports single-site WordPress only.', array('status'=>403)); }
        return true;
    }
    public static function routes() {
        $routes = array(
            '/info' => array('GET' => 'info'),
            '/draft' => array('GET' => 'draft_status', 'POST' => 'create_draft'),
            '/files' => array('GET' => 'files'),
            '/file' => array('GET' => 'read_file', 'POST' => 'write_file', 'DELETE' => 'delete_file'),
            '/edit' => array('POST' => 'edit_file'),
            '/search' => array('GET' => 'search_files'),
            '/classic' => array('POST' => 'create_classic_theme'),
            '/publish' => array('POST' => 'publish'),
            '/rollback' => array('POST' => 'rollback'),
            '/media' => array('POST' => 'upload'),
        );
        foreach ($routes as $route => $methods) {
            $handlers = array();
            foreach ($methods as $method => $callback) {
                $handlers[] = array('methods'=>$method, 'callback'=>array(__CLASS__, $callback), 'permission_callback'=>array(__CLASS__, 'allowed'));
            }
            register_rest_route(self::NS, $route, $handlers);
        }
    }
    public static function admin() { IdeaPress_Connection::landing(); }
    public static function info() {
        require_once ABSPATH . 'wp-admin/includes/plugin.php';
        $plugins = array();
        foreach (get_plugins() as $file=>$plugin) {
            $plugins[] = array('file'=>$file,'name'=>$plugin['Name'],'version'=>$plugin['Version'],'active'=>is_plugin_active($file));
        }
        $theme = wp_get_theme();
        return array('name'=>get_bloginfo('name'),'site_url'=>untrailingslashit(site_url()),'url'=>home_url(),'wordpress'=>get_bloginfo('version'),'php'=>PHP_VERSION,'bridge'=>self::VERSION,'theme'=>array('name'=>$theme->get('Name'),'stylesheet'=>get_stylesheet(),'template'=>get_template()),'plugins'=>$plugins,'capabilities'=>array('draft_themes','preview','rollback','media_import','native_media_transfer_v1','exact_edit','file_search','classic_themes','elementor_documents','elementor_widgets','elementor_backups','rest_api','extension_management','core_updates','wp_cli_host_dependent','abilities_host_dependent','diagnostics','wpcode_host_dependent','media_device_upload','file_outline','cli_read_allowlist','ability_schema','native_snippets','native_snippet_revisions','native_snippet_recovery','one_click_connection','scoped_application_passwords','php_hook_contexts','snippet_publish_pipeline','snippet_execution_receipt_v2','wp_api_emulation','exact_content_patch','wpcode_migration_dry_run','woocommerce_scalar_optional'),'woocommerce_available'=>function_exists('wc_get_product'),'multisite'=>is_multisite());
    }
    private static function lock() {
        // add_option is atomic because option_name is unique. No automatic expiry:
        // a crashed write requires explicit operator inspection before unlocking.
        if (!add_option('ideapress_theme_lock', time(), '', false)) {
            throw new RuntimeException('Theme operation is already running. If a worker crashed, inspect the draft before removing ideapress_theme_lock.');
        }
    }
    private static function unlock() { delete_option('ideapress_theme_lock'); }
    private static function guarded($callback) {
        $locked = false;
        try { self::lock(); $locked = true; return $callback(); }
        catch (Throwable $e) { return new WP_Error('ideapress_error', $e->getMessage(), array('status'=>409)); }
        finally { if ($locked) { self::unlock(); } }
    }
    private static function root() {
        $draft = get_option(self::DRAFT);
        if (!$draft || empty($draft['slug'])) { throw new RuntimeException('Create a draft first.'); }
        $root = get_theme_root() . '/' . $draft['slug'];
        if (is_link($root) || !is_dir($root)) { throw new RuntimeException('Draft directory is missing or unsafe.'); }
        return $root;
    }
    private static function path($path) {
        if (!is_string($path) || strlen($path)>300 || preg_match('~(^|/)[.]|[\\\\\x00-\x1f:]|^/~', $path)) { throw new RuntimeException('Unsafe file path.'); }
        if (!preg_match('/\.(php|css|js|json|html|txt)$/i', $path)) { throw new RuntimeException('Unsupported file extension. SVG uploads are disabled.'); }
        $root = realpath(self::root()); $parts = explode('/', $path); $candidate = $root;
        foreach ($parts as $part) {
            if ($part==='' || $part==='.' || $part==='..') { throw new RuntimeException('Unsafe file path.'); }
            $candidate .= '/' . $part;
            if (is_link($candidate)) { throw new RuntimeException('Symbolic links are not allowed.'); }
        }
        $parent = realpath(dirname($candidate));
        if (!$parent || ($parent!==$root && strpos($parent, $root . DIRECTORY_SEPARATOR)!==0)) { throw new RuntimeException('Parent directory must exist inside the draft.'); }
        return $candidate;
    }
    private static function copy_tree($source, $target, &$bytes, &$count) {
        if (is_link($source)) { throw new RuntimeException('Symlink in theme; copy refused.'); }
        if (!wp_mkdir_p($target)) { throw new RuntimeException('Cannot create draft directory.'); }
        foreach (new DirectoryIterator($source) as $item) {
            if ($item->isDot()) { continue; }
            if ($item->isLink()) { throw new RuntimeException('Symlink in theme; copy refused.'); }
            if (substr($item->getFilename(),0,1)==='.') { continue; }
            if (++$count>5000) { throw new RuntimeException('Theme exceeds 5000 entries.'); }
            $destination = $target . '/' . $item->getFilename();
            if ($item->isDir()) { self::copy_tree($item->getPathname(), $destination, $bytes, $count); }
            else {
                $bytes += $item->getSize();
                if ($bytes>50*1024*1024 || !copy($item->getPathname(), $destination)) { throw new RuntimeException('Theme exceeds 50MB or file copy failed.'); }
            }
        }
    }
    private static function fingerprint($root) {
        $entries=array(); $count=0; $bytes=0;
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root,FilesystemIterator::SKIP_DOTS)) as $file) {
            if ($file->isLink()) { throw new RuntimeException('Symlink in draft refused.'); }
            if (!$file->isFile()) { continue; }
            $bytes += $file->getSize();
            if (++$count>5000 || $bytes>50*1024*1024) { throw new RuntimeException('Draft size limit exceeded.'); }
            $entries[substr($file->getPathname(),strlen($root)+1)]=hash_file('sha256',$file->getPathname());
        }
        ksort($entries); return hash('sha256',wp_json_encode($entries));
    }
    public static function draft_status() {
        $draft = get_option(self::DRAFT);
        if (!$draft) { return array('exists'=>false,'previous'=>get_option(self::PREVIOUS, null)); }
        $token = wp_generate_password(40, false, false);
        set_transient('ideapress_preview_' . hash('sha256',$token), array('user'=>get_current_user_id(),'slug'=>$draft['slug']), 15*MINUTE_IN_SECONDS);
        return array('exists'=>true,'slug'=>$draft['slug'],'source'=>$draft['source'],'fingerprint'=>self::fingerprint(self::root()),'preview_url'=>add_query_arg('ideapress_preview',$token,home_url('/')),'expires_in'=>900,'previous'=>get_option(self::PREVIOUS, null));
    }
    public static function create_draft() {
        return self::guarded(function () {
            if (get_option(self::DRAFT)) { throw new RuntimeException('A draft already exists. Continue that draft; it was preserved.'); }
            $source = get_stylesheet(); $slug = 'ideapress-draft-' . strtolower(wp_generate_password(10,false,false));
            $target = get_theme_root() . '/' . $slug; $bytes=0; $count=0;
            self::copy_tree(get_stylesheet_directory(),$target,$bytes,$count);
            update_option('theme_mods_' . $slug,get_theme_mods(),false);
            update_option(self::DRAFT,array('slug'=>$slug,'source'=>$source,'created'=>time()),false);
            wp_clean_themes_cache();
            return self::draft_status();
        });
    }
    public static function preview() {
        if (empty($_GET['ideapress_preview'])) { return; }
        $token = sanitize_text_field(wp_unslash($_GET['ideapress_preview']));
        $entry = get_transient('ideapress_preview_' . hash('sha256',$token));
        if (!$entry || !is_user_logged_in() || (int)$entry['user']!==get_current_user_id() || !current_user_can('edit_theme_options')) { return; }
        $draft = get_option(self::DRAFT);
        if (!$draft || $draft['slug']!==$entry['slug']) { return; }
        $theme = wp_get_theme($draft['slug']); if (!$theme->exists()) { return; }
        if (!defined('DONOTCACHEPAGE')) { define('DONOTCACHEPAGE',true); }
        add_filter('pre_option_stylesheet', function () use ($draft) { return $draft['slug']; });
        add_filter('pre_option_template', function () use ($theme) { return $theme->get_template(); });
        add_action('send_headers', function () { nocache_headers(); header('Referrer-Policy: no-referrer'); header('X-Robots-Tag: noindex, nofollow'); });
    }
    public static function files() {
        try {
            $root = self::root(); $out=array(); $seen=0;
            $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root,FilesystemIterator::SKIP_DOTS));
            foreach ($iterator as $file) {
                if (++$seen>5000) { throw new RuntimeException('File listing limit reached.'); }
                $path = substr($file->getPathname(),strlen($root)+1);
                if ($file->isLink() || !$file->isFile() || preg_match('~(^|/)\.~',$path) || !preg_match('/\.(php|css|js|json|html|txt)$/i',$path)) { continue; }
                $out[]=array('path'=>$path,'bytes'=>$file->getSize());
            }
            return $out;
        } catch (Throwable $e) { return new WP_Error('ideapress_files',$e->getMessage(),array('status'=>400)); }
    }
    public static function read_file($request) {
        try {
            $path = self::path($request->get_param('path'));
            if (!is_file($path) || filesize($path)>1024*1024) { throw new RuntimeException('File missing or exceeds 1MB.'); }
            $content=file_get_contents($path);
            return array('path'=>$request->get_param('path'),'content'=>$content,'hash'=>hash('sha256',$content));
        } catch (Throwable $e) { return new WP_Error('ideapress_read',$e->getMessage(),array('status'=>400)); }
    }
    public static function write_file($request) {
        return self::guarded(function () use ($request) { return self::write_unlocked($request); });
    }
    private static function write_unlocked($request) {
            $path = self::path($request->get_param('path')); $content=$request->get_param('content'); $hash=$request->get_param('base_hash');
            if (!is_string($content) || strlen($content)>1024*1024 || !is_string($hash)) { throw new RuntimeException('Invalid content or base hash.'); }
            if (is_file($path) ? !hash_equals(hash_file('sha256',$path),$hash) : $hash!=='') { throw new RuntimeException('File changed since read. Read it again before editing.'); }
            if (substr(strtolower($path),-5)==='.json') { json_decode($content); if (json_last_error()!==JSON_ERROR_NONE) { throw new RuntimeException('Invalid JSON.'); } }
            $temp=tempnam(dirname($path),'ideapress-');
            if (!$temp) { throw new RuntimeException('Cannot create temporary file.'); }
            try {
                if (file_put_contents($temp,$content)===false) { throw new RuntimeException('Cannot write file.'); }
                if (substr(strtolower($path),-4)==='.php') {
                    if (!function_exists('exec') || !defined('PHP_BINARY') || !is_executable(PHP_BINARY) || strpos(basename(PHP_BINARY),'php')!==0 || strpos(basename(PHP_BINARY),'fpm')!==false || strpos(basename(PHP_BINARY),'cgi')!==false) { throw new RuntimeException('PHP CLI syntax validation unavailable; PHP write refused.'); }
                    $output=array(); $status=1; exec(escapeshellarg(PHP_BINARY) . ' -n -l ' . escapeshellarg($temp) . ' 2>&1', $output, $status);
                    if ($status!==0) { throw new RuntimeException('PHP syntax validation failed.'); }
                }
                chmod($temp,0644);
                if (!rename($temp,$path)) { throw new RuntimeException('Atomic file replacement failed.'); }
            } finally { if (file_exists($temp)) { unlink($temp); } }
            return array('path'=>$request->get_param('path'),'hash'=>hash('sha256',$content));
    }
    public static function edit_file($request) {
        return self::guarded(function () use ($request) {
            $path=self::path($request->get_param('path'));
            if (!is_file($path) || filesize($path)>1024*1024) { throw new RuntimeException('File missing or exceeds 1MB.'); }
            $old=$request->get_param('old_content'); $new=$request->get_param('new_content');
            if (!is_string($old) || $old==='' || !is_string($new)) { throw new RuntimeException('Exact nonempty old text and new text required.'); }
            $content=file_get_contents($path);
            if (substr_count($content,$old)!==1) { throw new RuntimeException('Old text must match exactly once. Read the file again.'); }
            $request->set_param('content',str_replace($old,$new,$content));
            return self::write_unlocked($request);
        });
    }
    public static function delete_file($request) {
        return self::guarded(function () use ($request) {
            $relative=$request->get_param('path'); $path=self::path($relative);
            if (in_array(strtolower($relative),array('style.css','index.php','functions.php','theme.json','templates/index.html'),true)) { throw new RuntimeException('Required theme file cannot be deleted.'); }
            $hash=$request->get_param('base_hash');
            if (!is_file($path) || !is_string($hash) || !hash_equals(hash_file('sha256',$path),$hash)) { throw new RuntimeException('File missing or changed since read.'); }
            if (!unlink($path)) { throw new RuntimeException('Cannot remove draft file.'); }
            return array('deleted'=>$relative);
        });
    }
    public static function search_files($request) {
        try {
            $query=$request->get_param('query');
            if (!is_string($query) || $query==='' || strlen($query)>800) { throw new RuntimeException('Search text required, up to 200 characters.'); }
            $files=self::files(); if (is_wp_error($files)) { return $files; }
            $matches=array(); $bytes=0; $scanned=0; $skipped=0;
            foreach ($files as $file) {
                if ($file['bytes']>1024*1024) { $skipped++; continue; }
                $bytes+=$file['bytes'];
                if ($bytes>10*1024*1024 || $scanned>=500) { return array('matches'=>$matches,'scanned'=>$scanned,'skipped'=>$skipped,'truncated'=>true); }
                $scanned++; $content=file_get_contents(self::path($file['path']));
                foreach (explode("\n",$content) as $number=>$line) {
                    if (strpos($line,$query)!==false) {
                        $matches[]=array('path'=>$file['path'],'line'=>$number+1,'text'=>substr($line,0,500));
                        if (count($matches)>=100) { return array('matches'=>$matches,'scanned'=>$scanned,'skipped'=>$skipped,'truncated'=>true); }
                    }
                }
            }
            return array('matches'=>$matches,'scanned'=>$scanned,'skipped'=>$skipped,'truncated'=>$skipped>0);
        } catch (Throwable $e) { return new WP_Error('ideapress_search',$e->getMessage(),array('status'=>400)); }
    }
    public static function create_classic_theme($request) {
        return self::guarded(function () use ($request) {
            if (get_option(self::DRAFT)) { throw new RuntimeException('An existing draft was preserved.'); }
            $name=$request->get_param('name');
            if (!is_string($name) || strlen($name)>400) { throw new RuntimeException('Theme name required.'); }
            $name=trim(preg_replace('/[^\p{L}\p{N} _-]/u','',$name));
            if ($name==='') { throw new RuntimeException('Theme name required.'); }
            $slug='ideapress-draft-' . strtolower(wp_generate_password(10,false,false));
            $target=get_theme_root() . '/' . $slug;
            if (!wp_mkdir_p($target)) { throw new RuntimeException('Cannot create draft directory.'); }
            $files=array(
                'style.css'=>"/*\nTheme Name: " . $name . "\nVersion: 1.0.0\nLicense: GPL-2.0-or-later\n*/\nbody{font-family:system-ui,sans-serif;margin:0;color:#17251d;background:#fafbf8}main{max-width:960px;margin:auto;padding:48px 24px}article{margin-bottom:32px}a{color:#246343}\n",
                'functions.php'=>"<?php\nadd_action('after_setup_theme', function () { add_theme_support('title-tag'); add_theme_support('post-thumbnails'); });\nadd_action('wp_enqueue_scripts', function () { wp_enqueue_style('ideapress-style',get_stylesheet_uri(),array(),wp_get_theme()->get('Version')); });\n",
                'header.php'=>"<!doctype html><html <?php language_attributes(); ?>><head><meta charset=\"<?php bloginfo('charset'); ?>\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><?php wp_head(); ?></head><body <?php body_class(); ?>><?php wp_body_open(); ?><main>\n",
                'index.php'=>"<?php get_header(); while(have_posts()): the_post(); ?><article><h1><a href=\"<?php the_permalink(); ?>\"><?php the_title(); ?></a></h1><?php the_content(); ?></article><?php endwhile; the_posts_pagination(); get_footer(); ?>\n",
                'footer.php'=>"</main><?php wp_footer(); ?></body></html>\n"
            );
            foreach ($files as $path=>$content) {
                if (file_put_contents($target . '/' . $path,$content)===false) { throw new RuntimeException('Cannot write starter theme.'); }
            }
            update_option(self::DRAFT,array('slug'=>$slug,'source'=>get_stylesheet(),'created'=>time()),false);
            wp_clean_themes_cache(); return self::draft_status();
        });
    }
    public static function publish() {
        return self::guarded(function () {
            $draft=get_option(self::DRAFT); self::root();
            if (get_stylesheet()!==$draft['source']) { throw new RuntimeException('Active theme changed since draft creation.'); }
            $theme=wp_get_theme($draft['slug']);
            if ($theme->errors()) { throw new RuntimeException('Draft theme is invalid.'); }
            $previous=get_stylesheet(); switch_theme($draft['slug']);
            if (get_stylesheet()!==$draft['slug']) { throw new RuntimeException('Theme switch failed.'); }
            update_option(self::PREVIOUS,array('slug'=>$previous,'published'=>$draft['slug']),false);
            delete_option(self::DRAFT); wp_clean_themes_cache();
            return array('published'=>get_stylesheet(),'previous'=>$previous,'warning'=>'Database content, Site Editor overrides, and page-builder data are not theme file backups.');
        });
    }
    public static function rollback() {
        return self::guarded(function () {
            $previous=get_option(self::PREVIOUS);
            if (!$previous || get_stylesheet()!==$previous['published'] || !wp_get_theme($previous['slug'])->exists()) { throw new RuntimeException('Previous theme unavailable or active theme changed.'); }
            switch_theme($previous['slug']);
            if (get_stylesheet()!==$previous['slug']) { throw new RuntimeException('Rollback failed.'); }
            delete_option(self::PREVIOUS);
            return array('active'=>get_stylesheet());
        });
    }
    public static function upload($request) {
        if (!current_user_can('upload_files')) { return new WP_Error('ideapress_upload','Upload permission required.',array('status'=>403)); }
        $url=esc_url_raw($request->get_param('url'));
        if (strpos($url,'https://')!==0 || !wp_http_validate_url($url)) { return new WP_Error('ideapress_url','Public HTTPS image URL required.',array('status'=>400)); }
        // wp_safe_remote_get validates every redirect destination against WordPress SSRF rules.
        $response=wp_safe_remote_get($url,array('timeout'=>20,'redirection'=>0,'limit_response_size'=>5*1024*1024+1));
        if (is_wp_error($response)) { return $response; }
        $body=wp_remote_retrieve_body($response);
        if (wp_remote_retrieve_response_code($response)!==200 || strlen($body)>5*1024*1024) { return new WP_Error('ideapress_download','Image download failed, redirected, or exceeds 5MB.',array('status'=>400)); }
        require_once ABSPATH . 'wp-admin/includes/file.php';
        require_once ABSPATH . 'wp-admin/includes/media.php';
        require_once ABSPATH . 'wp-admin/includes/image.php';
        $tmp=wp_tempnam('ideapress'); file_put_contents($tmp,$body);
        try {
            $mime=wp_get_image_mime($tmp); $types=array('image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','image/gif'=>'gif');
            if (!isset($types[$mime])) { return new WP_Error('ideapress_mime','Only JPEG, PNG, WebP and GIF are supported.',array('status'=>400)); }
            $id=media_handle_sideload(array('name'=>'ideapress-' . wp_generate_password(10,false,false) . '.' . $types[$mime],'tmp_name'=>$tmp),0);
            if (is_wp_error($id)) { return $id; }
            update_post_meta($id,'_wp_attachment_image_alt',sanitize_text_field($request->get_param('alt_text')));
            return array('id'=>$id,'url'=>wp_get_attachment_url($id));
        } finally { if (file_exists($tmp)) { unlink($tmp); } }
    }
}
