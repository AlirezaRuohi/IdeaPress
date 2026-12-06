<?php
require '/wordpress/wp-load.php';
require_once '/wordpress/wp-content/plugins/ideapress/ideapress.php';
function check_advanced($ok,$label) { if (!$ok) { throw new Exception('FAILED: '.$label); } echo 'PASS: '.$label."\n"; }
function advanced_rest($method,$path,$params=array()) { $r=new WP_REST_Request($method,$path); foreach ($params as $k=>$v) { $r->set_param($k,$v); } return rest_do_request($r); }
wp_set_current_user(0); check_advanced(advanced_rest('GET','/ideapress/v1/inventory')->get_status()===403,'Advanced routes reject unauthenticated access');
if(function_exists('wp_register_ability')) {
    add_action('wp_abilities_api_categories_init',function(){wp_register_ability_category('ideapress-test',array('label'=>'Test','description'=>'Integration fixtures'));});
    add_action('wp_abilities_api_init',function(){
        foreach(array('write'=>true,'denied'=>false) as $name=>$permitted){wp_register_ability('ideapress-test/'.$name,array('label'=>'Fixture '.$name,'description'=>'Test the actual ability permission and schema contract.','category'=>'ideapress-test','input_schema'=>array('type'=>'object','properties'=>array('value'=>array('type'=>'string')),'required'=>array('value'),'additionalProperties'=>false),'output_schema'=>array('type'=>'object'),'permission_callback'=>function()use($permitted){return $permitted;},'execute_callback'=>function($input){update_option('ideapress_test_ability',$input['value']);return array('value'=>$input['value']);}));}
        wp_register_ability('ideapress-test/read',array('label'=>'Read fixture','description'=>'Read-only fixture with explicit annotations.','category'=>'ideapress-test','meta'=>array('show_in_rest'=>true,'annotations'=>array('readonly'=>true,'destructive'=>false)),'input_schema'=>array('type'=>'object'),'output_schema'=>array('type'=>'object'),'permission_callback'=>function(){return current_user_can('manage_options');},'execute_callback'=>function(){return array('value'=>'read-only');}));
    });
}
wp_set_current_user(1); $info=advanced_rest('GET','/ideapress/v1/info')->get_data(); check_advanced($info['bridge']==='1.0.0','Bridge release diagnostics');
check_advanced(get_plugin_data(WP_PLUGIN_DIR.'/ideapress/ideapress.php',false,false)['UpdateURI']==='false','Private bridge cannot be replaced by a same-slug WordPress.org update');
$inventory=advanced_rest('GET','/ideapress/v1/inventory'); check_advanced($inventory->get_status()===200 && count($inventory->get_data()['plugins'])>0,'Read real plugin/theme inventory');
$routes=advanced_rest('GET','/ideapress/v1/rest-routes')->get_data(); check_advanced(in_array('wp/v2',$routes['namespaces'],true),'Discover REST namespaces');
$denied=advanced_rest('GET','/ideapress/v1/rest',array('route'=>'/ideapress/v1/rest')); check_advanced($denied->get_status()>=400,'Refuse recursive bridge dispatch');
check_advanced(advanced_rest('GET','/ideapress/v1/rest',array('route'=>'https://private.example'))->get_status()>=400,'Refuse external REST URL');
$rest=advanced_rest('GET','/ideapress/v1/rest',array('route'=>'/wp/v2/settings')); check_advanced($rest->get_status()===200 && isset($rest->get_data()['data']['title']),'Read through actual internal REST dispatch');
register_rest_route('ideapress-test/v1','/fields',array('methods'=>'GET','callback'=>function(){return array('id'=>1,'nested'=>array('value'=>'kept','discard'=>'omitted'),'heavy'=>str_repeat('css',10000));},'permission_callback'=>'__return_true'));
$filtered=advanced_rest('GET','/ideapress/v1/rest',array('route'=>'/ideapress-test/v1/fields','params'=>array('_fields'=>'id,nested.value')))->get_data();check_advanced($filtered['data']===array('id'=>1,'nested'=>array('value'=>'kept')),'Internal REST applies native nested _fields to arbitrary callbacks');
$id=wp_insert_post(array('post_title'=>'Elementor fixture','post_status'=>'publish','post_type'=>'page'));
$widgets=advanced_rest('GET','/ideapress/v1/elementor-widgets',array('widget'=>'heading'))->get_data(); check_advanced(!empty($widgets['widgets'][0]['controls']['title']),'Discover real Elementor heading controls');
$document=advanced_rest('GET','/ideapress/v1/elementor/'.$id)->get_data();
$elements=array(array('id'=>'box1','elType'=>'container','settings'=>array('content_width'=>'full'),'elements'=>array(array('id'=>'title1','elType'=>'widget','widgetType'=>'heading','settings'=>array('title'=>'Original heading','header_size'=>'h1'),'elements'=>array()))));
$save=advanced_rest('POST','/ideapress/v1/elementor/'.$id,array('base_hash'=>$document['hash'],'elements'=>$elements));
check_advanced($save->get_status()===200,'Save actual Elementor document using native lifecycle: '.wp_json_encode($save->get_data()));
check_advanced(get_post_status($id)==='publish','Elementor save preserves publishing status');
$state=$save->get_data()['document'];check_advanced($state['elements'][0]['elements'][0]['settings']['title']==='Original heading','Saved element tree is returned');
$patched=advanced_rest('POST','/ideapress/v1/elementor/'.$id,array('base_hash'=>$state['hash'],'operations'=>array(array('action'=>'settings','id'=>'title1','settings'=>array('title'=>'Updated heading','title_color'=>'#ff0000','typography_font_size_mobile'=>array('unit'=>'px','size'=>22))))));
check_advanced($patched->get_status()===200,'Edit heading/responsive controls through native Elementor');
$updated=$patched->get_data()['document'];check_advanced($updated['hash']!==$state['hash'],'Elementor fingerprint changes after edit');
check_advanced($updated['elements'][0]['elements'][0]['settings']['typography_font_size_mobile']['size']===22,'Responsive mobile setting is retained in the actual Elementor document');
check_advanced(advanced_rest('POST','/ideapress/v1/elementor/'.$id,array('base_hash'=>$state['hash'],'elements'=>$elements))->get_status()===409,'Reject stale Elementor document writes');
$backups=advanced_rest('GET','/ideapress/v1/elementor/'.$id.'/backups')->get_data();check_advanced(count($backups)===2,'Create one recoverable backup before each save');
$restored=advanced_rest('POST','/ideapress/v1/elementor/'.$id,array('base_hash'=>$updated['hash'],'revision_id'=>$patched->get_data()['backup_revision_id']));check_advanced($restored->get_status()===200 && $restored->get_data()['document']['elements'][0]['elements'][0]['settings']['title']==='Original heading','Restore exact Elementor backup');
$html=\Elementor\Plugin::$instance->frontend->get_builder_content_for_display($id);check_advanced(strpos($html,'Original heading')!==false,'Native Elementor frontend renders restored content');
$state=$restored->get_data()['document'];$ops=array(array('action'=>'insert','parent_id'=>'box1','index'=>1,'element'=>array('id'=>'text1','elType'=>'widget','widgetType'=>'text-editor','settings'=>array('editor'=>'Second widget'),'elements'=>array())),array('action'=>'move','id'=>'title1','parent_id'=>'box1','index'=>1));
$moved=advanced_rest('POST','/ideapress/v1/elementor/'.$id,array('base_hash'=>$state['hash'],'operations'=>$ops));check_advanced($moved->get_status()===200 && $moved->get_data()['document']['elements'][0]['elements'][0]['id']==='text1','Insert a widget and move an existing widget');
$state=$moved->get_data()['document'];$bad=$state['elements'];$bad[0]['elements'][0]['id']='title1';check_advanced(advanced_rest('POST','/ideapress/v1/elementor/'.$id,array('base_hash'=>$state['hash'],'elements'=>$bad))->get_status()===409,'Reject duplicate Elementor IDs');
check_advanced(advanced_rest('POST','/ideapress/v1/elementor/'.$id,array('base_hash'=>$state['hash'],'operations'=>array(array('action'=>'move','id'=>'box1','parent_id'=>'box1','index'=>0))))->get_status()===409,'Reject moving a container inside itself');
check_advanced(advanced_rest('GET','/ideapress/v1/elementor/'.$id.'/diagnose')->get_data()['element_count']===3,'Diagnose actual Elementor element count');
$diagnostics=advanced_rest('GET','/ideapress/v1/diagnostics')->get_data();check_advanced(isset($diagnostics['database_queries'],$diagnostics['peak_memory_bytes']),'Bounded request diagnostics');
$cli=advanced_rest('GET','/ideapress/v1/cli')->get_data();check_advanced(!$cli['available'],'Report unavailable host WP-CLI explicitly');
check_advanced(advanced_rest('POST','/ideapress/v1/cli-read',array('args'=>array('plugin','list'),'engine'=>'native'))->get_status()===503,'Native-only CLI reports missing binary');
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'install','item'=>'hello-dolly'))->get_status()===409,'Require backup confirmation for extension mutations');
check_advanced(advanced_rest('POST','/ideapress/v1/core',array('target_version'=>'0.0.0','locale'=>'en_US','backup_confirmed'=>true))->get_status()===409,'Refuse nonexistent core update offer');
check_advanced(advanced_rest('POST','/ideapress/v1/maintenance',array('action'=>'flush_object_cache'))->get_status()===200,'Run requested WordPress cache maintenance');
$abilities=advanced_rest('GET','/ideapress/v1/abilities')->get_data();check_advanced(isset($abilities['available'],$abilities['abilities']),'Report actual Abilities API availability');
if($abilities['available']){
    check_advanced(in_array('ideapress-test/write',array_column($abilities['abilities'],'name'),true),'Discover actual registered ability schemas');
    $schema=advanced_rest('GET','/ideapress/v1/ability-schema',array('name'=>'ideapress-test/write'));check_advanced($schema->get_status()===200&&$schema->get_data()['input_schema']['required']===array('value'),'Read actual single ability schema');
    check_advanced($schema->get_data()['read_rest_route']===null,'Unknown/mutating ability annotations never advertise read-only execution');
    $compact=advanced_rest('GET','/ideapress/v1/abilities',array('include_schemas'=>'0'))->get_data();check_advanced(!array_key_exists('input_schema',$compact['abilities'][0]),'Ability discovery can omit bulky schemas');
    $read=advanced_rest('GET','/ideapress/v1/ability-schema',array('name'=>'ideapress-test/read'))->get_data();check_advanced($read['annotations']['readonly']===true&&$read['read_rest_route']==='/wp-abilities/v1/abilities/ideapress-test/read/run','Expose actual native read-only ability route');
    $read_result=advanced_rest('GET','/ideapress/v1/rest',array('route'=>$read['read_rest_route'],'params'=>array('input'=>array())));check_advanced($read_result->get_status()===200&&$read_result->get_data()['data']['value']==='read-only','Existing generic GET executes native read-only abilities with WordPress permissions');
    $ability=advanced_rest('POST','/ideapress/v1/abilities',array('name'=>'ideapress-test/write','input'=>array('value'=>'saved')));check_advanced($ability->get_status()===200 && get_option('ideapress_test_ability')==='saved','Execute actual WordPress ability');
    check_advanced(advanced_rest('POST','/ideapress/v1/abilities',array('name'=>'ideapress-test/denied','input'=>array('value'=>'not-saved')))->get_status()>=400 && get_option('ideapress_test_ability')==='saved','Preserve ability-specific permission callback');
    check_advanced(advanced_rest('POST','/ideapress/v1/abilities',array('name'=>'ideapress-test/write','input'=>array('value'=>42)))->get_status()>=400,'Preserve ability input-schema validation');
}
// Use real WordPress installers and upgraders with locally supplied test packages.
add_filter('plugins_api',function($result,$action,$args){if($args->slug==='ideapress-fixture'){return (object)array('name'=>'Fixture','slug'=>'ideapress-fixture','version'=>'1.0','download_link'=>'https://downloads.wordpress.org/plugin/ideapress-fixture.1.0.zip');}return $result;},10,3);
add_filter('themes_api',function($result,$action,$args){if($args->slug==='ideapress-fixture'){return (object)array('name'=>'Fixture','slug'=>'ideapress-fixture','version'=>'1.0','download_link'=>'https://downloads.wordpress.org/theme/ideapress-fixture.1.0.zip');}return $result;},10,3);
add_filter('upgrader_pre_download',function($result,$package){if(preg_match('~downloads.wordpress.org/(plugin|theme)/ideapress-fixture\.(1\.0|2\.0)\.zip$~',$package,$m)){$copy=wp_tempnam('fixture');copy('/tmp/ideapress-fixture-'.$m[1].'-'.$m[2].'.zip',$copy);return $copy;}return $result;},10,2);
add_filter('pre_http_request',function($result,$args,$url){
    if(strpos($url,'api.wordpress.org/plugins/update-check/')!==false){return array('headers'=>array(),'response'=>array('code'=>200,'message'=>'OK'),'body'=>wp_json_encode(array('plugins'=>array('ideapress-fixture/ideapress-fixture.php'=>array('slug'=>'ideapress-fixture','plugin'=>'ideapress-fixture/ideapress-fixture.php','new_version'=>'2.0','package'=>'https://downloads.wordpress.org/plugin/ideapress-fixture.2.0.zip','url'=>'https://wordpress.org/plugins/ideapress-fixture/')),'translations'=>array(),'no_update'=>array())));}
    if(strpos($url,'api.wordpress.org')!==false){return new WP_Error('test_offline','Use fixture update offers.');}return $result;
},10,3);
$plugin='ideapress-fixture/ideapress-fixture.php';
$p=advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'install','item'=>'ideapress-fixture','backup_confirmed'=>true));check_advanced($p->get_status()===200,'Install plugin using real Plugin_Upgrader: '.wp_json_encode($p->get_data()));
check_advanced(get_plugins()[$plugin]['Version']==='1.0','Installed plugin version is 1.0');
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'activate','item'=>$plugin,'backup_confirmed'=>true))->get_status()===200 && is_plugin_active($plugin),'Activate installed plugin');
$offers=(object)array('last_checked'=>time(),'checked'=>array($plugin=>'1.0'),'response'=>array($plugin=>(object)array('slug'=>'ideapress-fixture','plugin'=>$plugin,'new_version'=>'2.0','package'=>'https://downloads.wordpress.org/plugin/ideapress-fixture.2.0.zip','url'=>'https://wordpress.org/plugins/ideapress-fixture/')));set_site_transient('update_plugins',$offers);
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'update','item'=>$plugin,'target_version'=>'3.0','backup_confirmed'=>true))->get_status()===409,'Reject a changed plugin update offer');
delete_site_transient('update_plugins');
$p=advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'update','item'=>$plugin,'target_version'=>'2.0','backup_confirmed'=>true));check_advanced($p->get_status()===200,'Upgrade plugin using real Plugin_Upgrader: '.wp_json_encode($p->get_data()));check_advanced(get_plugins()[$plugin]['Version']==='2.0' && is_plugin_active($plugin),'Plugin upgrade preserves activation');
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'delete','item'=>$plugin,'backup_confirmed'=>true))->get_status()===409,'Reject deletion of active plugin');
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'deactivate','item'=>$plugin,'backup_confirmed'=>true))->get_status()===200 && !is_plugin_active($plugin),'Deactivate plugin');
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'plugin','action'=>'delete','item'=>$plugin,'backup_confirmed'=>true))->get_status()===200 && !isset(get_plugins()[$plugin]),'Delete inactive plugin');
$p=advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'theme','action'=>'install','item'=>'ideapress-fixture','backup_confirmed'=>true));check_advanced($p->get_status()===200 && wp_get_theme('ideapress-fixture')->exists(),'Install theme using real Theme_Upgrader');
$theme_offers=(object)array('last_checked'=>time(),'checked'=>array('ideapress-fixture'=>'1.0'),'response'=>array('ideapress-fixture'=>array('theme'=>'ideapress-fixture','new_version'=>'2.0','package'=>'https://downloads.wordpress.org/theme/ideapress-fixture.2.0.zip','url'=>'https://wordpress.org/themes/ideapress-fixture/')));set_site_transient('update_themes',$theme_offers);
$p=advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'theme','action'=>'update','item'=>'ideapress-fixture','target_version'=>'2.0','backup_confirmed'=>true));check_advanced($p->get_status()===200 && wp_get_theme('ideapress-fixture')->get('Version')==='2.0','Upgrade theme using real Theme_Upgrader');
$original=get_stylesheet();check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'theme','action'=>'activate','item'=>'ideapress-fixture','backup_confirmed'=>true))->get_status()===200 && get_stylesheet()==='ideapress-fixture','Activate theme');
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'theme','action'=>'delete','item'=>'ideapress-fixture','backup_confirmed'=>true))->get_status()===409,'Protect active theme from deletion');switch_theme($original);
check_advanced(advanced_rest('POST','/ideapress/v1/extensions',array('kind'=>'theme','action'=>'delete','item'=>'ideapress-fixture','backup_confirmed'=>true))->get_status()===200 && !wp_get_theme('ideapress-fixture')->exists(),'Delete inactive theme');
register_rest_route('ideapress-test/v1','/denied',array('methods'=>'GET','callback'=>function(){return array('unexpected'=>true);},'permission_callback'=>function(){return false;}));
check_advanced(advanced_rest('GET','/ideapress/v1/rest',array('route'=>'/ideapress-test/v1/denied'))->get_status()===403,'Generic REST preserves target route permissions');
define('IDEAPRESS_REST_NAMESPACES','wp/v2');check_advanced(advanced_rest('GET','/ideapress/v1/rest',array('route'=>'/elementor/v1'))->get_status()===403,'Host can restrict generic REST namespaces');
echo "WORDPRESS_ADVANCED_PASSED\n";
