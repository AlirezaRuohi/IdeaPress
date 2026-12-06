<?php
require '/wordpress/wp-load.php';
require_once '/wordpress/wp-content/plugins/ideapress/ideapress.php';
function check($condition,$label) { if (!$condition) { throw new Exception('FAILED: ' . $label); } echo 'PASS: ' . $label . "\n"; }
wp_set_current_user(0);
check(is_wp_error(IdeaPress_Bridge::allowed()),'Unauthenticated bridge access denied');
wp_set_current_user(1);
check(IdeaPress_Bridge::allowed()===true,'Administrator bridge access allowed');
$info=IdeaPress_Bridge::info();check($info['bridge']==='0.8.0','Bridge diagnostics');
$original=get_stylesheet();$draft=IdeaPress_Bridge::create_draft();check(!is_wp_error($draft)&&$draft['exists'],'Create real theme draft');
check(get_stylesheet()===$original,'Draft leaves active theme unchanged');
check(is_wp_error(IdeaPress_Bridge::create_draft()),'Existing draft preserved');
$files=IdeaPress_Bridge::files();check(is_array($files)&&count($files)>0,'List real draft files');
function req($params) { $r=new WP_REST_Request();foreach($params as $k=>$v){$r->set_param($k,$v);}return $r; }
$read=IdeaPress_Bridge::read_file(req(array('path'=>'style.css')));check(isset($read['hash']),'Read draft file hash');
$changed=IdeaPress_Bridge::write_file(req(array('path'=>'style.css','content'=>$read['content'] . "\n/* IdeaPress test */\n",'base_hash'=>$read['hash'])));check(!is_wp_error($changed),'Atomic CSS draft write');
check(is_wp_error(IdeaPress_Bridge::write_file(req(array('path'=>'style.css','content'=>'stale','base_hash'=>$read['hash'])))),'Stale write rejected');
foreach(array('../wp-config.php','/wp-config.php','foo/../../wp-config.php','foo\\bar.php','.hidden.php','foo.svg') as $path){check(is_wp_error(IdeaPress_Bridge::read_file(req(array('path'=>$path)))),'Unsafe path rejected: ' . $path);}
$new=IdeaPress_Bridge::write_file(req(array('path'=>'new.json','content'=>'{"valid":true}','base_hash'=>'')));check(!is_wp_error($new),'New JSON file');
$bad=IdeaPress_Bridge::write_file(req(array('path'=>'bad.json','content'=>'invalid','base_hash'=>'')));check(is_wp_error($bad),'Invalid JSON rejected');
$badphp=IdeaPress_Bridge::write_file(req(array('path'=>'bad.php','content'=>'<?php function {','base_hash'=>'')));check(is_wp_error($badphp),'Invalid or unlintable PHP rejected');
$read=IdeaPress_Bridge::read_file(req(array('path'=>'new.json')));
$edited=IdeaPress_Bridge::edit_file(req(array('path'=>'new.json','old_content'=>'true','new_content'=>'false','base_hash'=>$read['hash'])));check(!is_wp_error($edited),'Exact file edit');
check(is_wp_error(IdeaPress_Bridge::edit_file(req(array('path'=>'new.json','old_content'=>'false','new_content'=>'true','base_hash'=>$read['hash'])))),'Stale exact edit rejected');
check(is_wp_error(IdeaPress_Bridge::edit_file(req(array('path'=>'new.json','old_content'=>'missing','new_content'=>'true','base_hash'=>$edited['hash'])))),'Missing exact edit match rejected');
$search=IdeaPress_Bridge::search_files(req(array('query'=>'IdeaPress test')));check(count($search['matches'])>=1,'Literal draft file search');
check(is_wp_error(IdeaPress_Bridge::delete_file(req(array('path'=>'style.css','base_hash'=>$changed['hash'])))),'Required theme file deletion rejected');
check(is_wp_error(IdeaPress_Bridge::delete_file(req(array('path'=>'new.json','base_hash'=>$read['hash'])))),'Stale file deletion rejected');
check(!is_wp_error(IdeaPress_Bridge::delete_file(req(array('path'=>'new.json','base_hash'=>$edited['hash'])))),'Delete optional draft file');
check(is_wp_error(IdeaPress_Bridge::read_file(req(array('path'=>'new.json')))),'Deleted file unavailable');
check(is_wp_error(IdeaPress_Bridge::create_classic_theme(req(array('name'=>'New theme')))),'Classic theme preserves existing draft');
$after=IdeaPress_Bridge::draft_status();check($after['fingerprint']!==$draft['fingerprint'],'Draft fingerprint detects edits');
$published=IdeaPress_Bridge::publish();check(!is_wp_error($published)&&get_stylesheet()===$draft['slug'],'Publish activates separate theme');
check(is_dir(get_theme_root() . '/' . $original),'Original theme files preserved');
$rollback=IdeaPress_Bridge::rollback();check(!is_wp_error($rollback)&&get_stylesheet()===$original,'Rollback restores original active theme');
$classic=IdeaPress_Bridge::create_classic_theme(req(array('name'=>'قالب تازه */ unsafe')));check(!is_wp_error($classic)&&$classic['exists'],'Create new classic theme');
check(get_stylesheet()===$original,'Classic draft leaves active theme unchanged');
$theme=wp_get_theme($classic['slug']);check(!$theme->errors(),'Classic theme accepted by WordPress');
foreach(array('functions.php','header.php','index.php','footer.php') as $file){$code=file_get_contents(get_theme_root().'/'.$classic['slug'].'/'.$file);token_get_all($code,TOKEN_PARSE);}
check(true,'Starter PHP files parse in real PHP');
check(!is_wp_error(IdeaPress_Bridge::publish()),'Publish classic theme');
check(!is_wp_error(IdeaPress_Bridge::rollback())&&get_stylesheet()===$original,'Rollback classic theme');
// Exercise the actual WordPress REST endpoints used by the control plane.
function rest($method,$path,$params=array()){$r=new WP_REST_Request($method,$path);foreach($params as $k=>$v){$r->set_param($k,$v);}return rest_do_request($r);}
$server=rest_get_server();IdeaPress_Bridge::routes();
wp_set_current_user(0);check(rest('GET','/ideapress/v1/info')->get_status()>=400,'REST bridge rejects unauthenticated access');
wp_set_current_user(1);check(rest('GET','/ideapress/v1/info')->get_status()===200,'REST bridge accepts administrator');
$term=rest('POST','/wp/v2/categories',array('name'=>'IdeaPress category'));check($term->get_status()===201,'REST create category');$tid=$term->get_data()['id'];
check(rest('POST','/wp/v2/categories/'.$tid,array('name'=>'Renamed category'))->get_status()===200,'REST edit category');
$post=rest('POST','/wp/v2/posts',array('title'=>'Original title','content'=>'Original body','status'=>'publish','categories'=>array($tid)));check($post->get_status()===201,'REST create published content');$pid=$post->get_data()['id'];
check(rest('POST','/wp/v2/posts/'.$pid,array('title'=>'New title'))->get_status()===200,'REST edit published content');
$revisions=rest('GET','/wp/v2/posts/'.$pid.'/revisions',array('context'=>'edit'))->get_data();check(count($revisions)>0,'REST read content revisions');
$revision=rest('GET','/wp/v2/posts/'.$pid.'/revisions/'.$revisions[count($revisions)-1]['id'],array('context'=>'edit'))->get_data();
check(rest('POST','/wp/v2/posts/'.$pid,array('title'=>$revision['title']['raw'],'content'=>$revision['content']['raw'],'excerpt'=>$revision['excerpt']['raw']))->get_status()===200,'REST restore revision fields');
check(get_post_status($pid)==='publish','Revision restore preserves publish status');
check(rest('DELETE','/wp/v2/categories/'.$tid,array('force'=>true))->get_status()===200,'REST delete category');check(get_post($pid)!==null,'Category deletion preserves post');
check(rest('POST','/wp/v2/settings',array('title'=>'IdeaPress test site'))->get_status()===200,'REST update general settings');
echo "WORDPRESS_INTEGRATION_PASSED\n";
