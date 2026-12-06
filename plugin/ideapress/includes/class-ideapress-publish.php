<?php
if (!defined('ABSPATH')) { exit; }
/** One exact reviewed release: validate -> snapshot -> activate -> scoped cache -> public smoke -> conditional rollback. */
final class IdeaPress_Publish {
    private static function candidate($r){
        if(defined('IDEAPRESS_DISABLE_SNIPPETS')&&IDEAPRESS_DISABLE_SNIPPETS)throw new RuntimeException('Native execution is disabled; save inactive until recovery is complete.',403);$input=$r->get_params();if(absint($r['id'])){$existing=IdeaPress_Snippets::read(array('id'=>absint($r['id'])));if(is_wp_error($existing)||!is_string($r['base_hash'])||!hash_equals($existing['hash'],$r['base_hash']))throw new RuntimeException('Snippet changed before review.',409);require_once __DIR__.'/class-ideapress-migration.php';IdeaPress_Migration::assert_source_stopped($existing['id']);$input['priority']=$input['priority']??$existing['priority'];foreach(array('hook','contexts','accepted_args') as $key)if(!array_key_exists($key,$input)&&array_key_exists($key,$existing))$input[$key]=$existing[$key];}$data=IdeaPress_Snippets::validate($input);$path=$r['health_path']??'/';$decoded=rawurldecode($path);
        if(!is_string($path)||strlen($path)>1000||substr($path,0,1)!=='/'||substr($path,0,2)==='//'||preg_match('~[\\\\?#\x00-\x20]|wp-admin|wp-login|wp-json|xmlrpc|\.\.~i',$decoded))throw new RuntimeException('Health check must target a public same-site path without query, credentials or fragments.',400);
        $caches=$r['cache_actions']??array();if(!is_array($caches)||count($caches)>2||array_diff($caches,array('object','litespeed')))throw new RuntimeException('Unknown cache continuation.',400);
        if(in_array('litespeed',$caches,true)&&!has_action('litespeed_purge_all'))throw new RuntimeException('Requested LiteSpeed purge is unavailable.',409);
        $contains=$r['health_contains']??'';if(!is_string($contains)||strlen($contains)>1000)throw new RuntimeException('Use a bounded health assertion.',400);
        if($data['location']==='php_hook'&&$data['contexts']!==array('frontend'))throw new RuntimeException('Public smoke cannot verify non-frontend hook contexts; save inactive and verify on staging.',400);
        if(strpos($data['location'],'admin_')===0)throw new RuntimeException('Public smoke cannot verify admin code. Save inactive and use the separate reviewed activation on staging.',400);
        return array('id'=>absint($r['id']),'base_hash'=>$r['base_hash']??'','title'=>sanitize_text_field($r['title']), 'code_type'=>$data['code_type'],'code'=>$data['code'],'location'=>$data['location'],'priority'=>$data['priority'],'hook'=>$data['hook']??null,'contexts'=>$data['contexts']??null,'accepted_args'=>$data['accepted_args']??null,'cache_actions'=>array_values(array_unique($caches)),'health_path'=>$path,'health_contains'=>$contains);
    }
    public static function preview($r){try{if(!IdeaPress_Snippets::allowed())throw new RuntimeException('Snippet administrator required.',403);$c=self::candidate($r);$external=$c;if(!$c['id'])unset($external['id'],$external['base_hash']);foreach(array('hook','contexts','accepted_args') as $field)if($external[$field]===null)unset($external[$field]);return array('candidate'=>$external,'review_hash'=>hash('sha256',wp_json_encode($c)),'validation'=>array('php_syntax'=>$c['code_type']==='php'?'passed':'not_applicable','javascript_css_lint'=>'not_performed','runtime_execution'=>'not_performed'),'health_coverage'=>'Public HTTP response, signed WordPress probe, observed native PHP run/insertion and optional text assertion. JavaScript client execution, visual behavior and AJAX are not tested.','writes'=>false);}catch(Throwable $e){return new WP_Error('ideapress_publish_preview',$e->getMessage(),array('status'=>in_array($e->getCode(),array(400,403),true)?$e->getCode():409));}}
    public static function probe_headers(){
        $raw=$_SERVER['HTTP_X_IDEAPRESS_PROBE']??'';$target=$_SERVER['HTTP_X_IDEAPRESS_TARGET']??'';
        if(!preg_match('/^(\d{1,12})\.([a-f0-9]{32})\.([a-f0-9]{64})$/D',$raw,$m)||abs(time()-(int)$m[1])>60||!preg_match('/^[1-9][0-9]{0,18}-[a-f0-9]{64}$/D',$target))return;
        if(!hash_equals(hash_hmac('sha256',$m[1].'.'.$m[2].'|'.$target,wp_salt('nonce')),$m[3])||!empty($GLOBALS['ideapress_verified_probe']))return;
        if(!defined('DONOTCACHEPAGE'))define('DONOTCACHEPAGE',true);nocache_headers();header('X-IdeaPress-Probe: '.$raw);
        $GLOBALS['ideapress_verified_probe']=array('target'=>$target,'registered'=>false,'executed'=>false,'failed'=>false);
        // Only an authenticated smoke request gets this bounded streaming envelope.
        // Inner optimizers finish first. Their HTML-comment removal cannot erase the final receipt.
        ob_start(function($chunk,$phase)use($raw,$target){
            if(!($phase&PHP_OUTPUT_HANDLER_FINAL)||($phase&PHP_OUTPUT_HANDLER_CLEAN))return $chunk;
            $p=$GLOBALS['ideapress_verified_probe'];
            $payload=array('v'=>2,'target'=>$target,'executed'=>$p['executed']&&!$p['failed'],'trace'=>array('target_registered'=>$p['registered'],'target_failed'=>$p['failed'],'wp'=>did_action('wp')>0,'wp_head'=>did_action('wp_head')>0,'wp_footer'=>did_action('wp_footer')>0));
            $receipt=wp_json_encode(array('payload'=>$payload,'signature'=>hash_hmac('sha256','execution|'.$raw.'|'.wp_json_encode($payload),wp_salt('nonce'))));
            if(!headers_sent())header('X-IdeaPress-Execution: '.base64_encode($receipt));
            return $chunk.'<script type="application/json" id="ideapress-probe-receipt">'.$receipt.'</script>';
        },16384);
    }
    public static function observe_native($id,$code,$stage){
        if(empty($GLOBALS['ideapress_verified_probe'])||$GLOBALS['ideapress_verified_probe']['target']!==$id.'-'.hash('sha256',$code))return;
        if(in_array($stage,array('registered','executed','failed'),true))$GLOBALS['ideapress_verified_probe'][$stage]=true;
    }
    private static function execution_receipt($response,$body,$signed,$target){
        $items=array();$encoded=(string)wp_remote_retrieve_header($response,'x-ideapress-execution');if(strlen($encoded)<=6000){$decoded=base64_decode($encoded,true);if($decoded!==false)$items[]=$decoded;}
        if(preg_match_all('~<script type="application/json" id="ideapress-probe-receipt">([^<]{1,4096})</script>~',$body,$matches))foreach(array_slice($matches[1],-5) as $item)$items[]=$item;
        foreach($items as $item){$r=json_decode($item,true);$p=$r['payload']??null;
            if(!is_array($p)||($p['v']??null)!==2||($p['target']??'')!==$target||!is_bool($p['executed']??null)||!is_string($r['signature']??null))continue;
            if(hash_equals(hash_hmac('sha256','execution|'.$signed.'|'.wp_json_encode($p),wp_salt('nonce')),$r['signature']))return $p;
        }return null;
    }
    private static function caches($actions){$out=array();foreach($actions as $a){if($a==='object'){$ok=wp_cache_flush();if($ok===false)throw new RuntimeException('Object cache refused purge.');}else do_action('litespeed_purge_all');$out[]=$a;}return $out;}
    private static function smoke($c,$snippet_id){
        $target=$snippet_id.'-'.hash('sha256',$c['code']);$nonce=time().'.'.bin2hex(random_bytes(16));$signed=$nonce.'.'.hash_hmac('sha256',$nonce.'|'.$target,wp_salt('nonce'));
        $url=add_query_arg('ideapress_probe',substr(hash('sha256',$nonce),0,16),home_url($c['health_path']));
        $start=microtime(true);$r=wp_safe_remote_get($url,array('timeout'=>12,'redirection'=>0,'limit_response_size'=>1048576,'headers'=>array('X-IdeaPress-Probe'=>$signed,'X-IdeaPress-Target'=>$target,'Cache-Control'=>'no-cache'),'sslverify'=>true));
        if(is_wp_error($r))return array('ok'=>false,'error'=>'Public probe failed: '.$r->get_error_code(),'failure_reasons'=>array('public_probe_transport_failed'),'duration_ms'=>round((microtime(true)-$start)*1000,2));
        return array_merge(self::evaluate_probe($c,$r,$signed,$target),array('duration_ms'=>round((microtime(true)-$start)*1000,2)));
    }
    private static function evaluate_probe($c,$r,$signed,$target){
        $body=wp_remote_retrieve_body($r);$status=wp_remote_retrieve_response_code($r);$origin=(string)wp_remote_retrieve_header($r,'x-ideapress-probe');$receipt=self::execution_receipt($r,$body,$signed,$target);$executed=$receipt!==null&&$receipt['executed'];$content=preg_replace('~<script type="application/json" id="ideapress-probe-receipt">[^<]{1,4096}</script>~','',$body);$assertion=$c['health_contains']===''?strlen($content)>0:strpos($content,$c['health_contains'])!==false;$failures=array();
        if($status!==200)$failures[]='unexpected_http_status';if(!hash_equals($signed,$origin))$failures[]='wordpress_probe_unverified';if(!$receipt)$failures[]='execution_receipt_missing_or_invalid';elseif(!$executed)$failures[]='target_not_executed';if(!$assertion)$failures[]='assertion_missing';if($content==='')$failures[]='response_empty';if(strlen($body)>=1048576)$failures[]='response_limit_reached';
        return array('ok'=>!$failures,'status'=>$status,'wordpress_probe_verified'=>hash_equals($signed,$origin),'execution_receipt_verified'=>$receipt!==null,'native_insertion_observed'=>$executed,'assertion'=>$c['health_contains']===''?($assertion?'nonempty_response':'empty_response'):($assertion?'matched':'missing'),'failure_reasons'=>$failures,'execution_trace'=>$receipt['trace']??null,'response_bytes'=>strlen($body));
    }
    private static function request($data){$r=new WP_REST_Request('POST');foreach($data as $k=>$v)$r->set_param($k,$v);return $r;}
    public static function status($r){if(!IdeaPress_Snippets::allowed())return new WP_Error('forbidden','Administrator required.',array('status'=>403));$key=(string)$r['request_id'];if(!preg_match('/^[a-f0-9-]{36}$/D',$key))return new WP_Error('invalid','Use a UUID.',array('status'=>400));$d=get_option('ideapress_release_'.$key,false);if(!$d)return array('request_id'=>$key,'deployment_status'=>'not_found');if(!empty($d['snippet_id'])){$state=IdeaPress_Snippets::read(array('id'=>$d['snippet_id']));$d['current_state']=is_wp_error($state)?array('available'=>false):array('active'=>$state['active'],'hash'=>$state['hash'],'matches_recorded_release'=>isset($d['snippet_hash'])&&hash_equals($d['snippet_hash'],$state['hash']));}return $d;}
    public static function deploy($r){return IdeaPress_Snippets::locked($r,function()use($r){
        if($r['backup_confirmed']!==true)throw new RuntimeException('Confirm a current full backup; snippet revisions are not a full site backup.',409);
        $request=(string)$r['request_id'];if(!preg_match('/^[a-f0-9-]{36}$/D',$request))throw new RuntimeException('A release UUID is required.',400);$key='ideapress_release_'.$request;$raw=array();foreach(array('id','base_hash','title','code_type','code','priority','location','hook','contexts','accepted_args','cache_actions','health_path','health_contains','review_hash') as $field)$raw[$field]=$r[$field]??null;$fingerprint=hash('sha256',wp_json_encode($raw));$old=get_option($key,false);
        if($old){if(!isset($old['request_fingerprint'])||!hash_equals($old['request_fingerprint'],$fingerprint))throw new RuntimeException('Release UUID was used for different code.',409);if($old['deployment_status']==='executing')throw new RuntimeException('Earlier release outcome is uncertain. Inspect it; it will not be replayed.',409);if($old['deployment_status']==='active'&&!empty($old['snippet_id'])){$state=IdeaPress_Snippets::read(array('id'=>$old['snippet_id']));if(is_wp_error($state)||!hash_equals($old['snippet_hash'],$state['hash']))return array_merge($old,array('original_deployment_status'=>'active','deployment_status'=>'superseded','replayed'=>true));}return array_merge($old,array('replayed'=>true));}
        $c=self::candidate($r);$hash=hash('sha256',wp_json_encode($c));if(!is_string($r['review_hash'])||!hash_equals($hash,$r['review_hash']))throw new RuntimeException('Candidate differs from reviewed version. Run preview again and deploy its returned candidate unchanged, including ID/base hash, code, location, priority, hook/context, health path/assertion and cache actions.',409);
        $before=$c['id']?IdeaPress_Snippets::read(array('id'=>$c['id'])):null;if(is_wp_error($before))throw new RuntimeException($before->get_error_message());
        $receipt=array('request_id'=>$request,'review_hash'=>$hash,'request_fingerprint'=>$fingerprint,'deployment_status'=>'executing','created'=>time());if(!add_option($key,$receipt,'',false))throw new RuntimeException('Release already exists.',409);
        $saved=null;$active=null;$backup=null;$purged=array();$stage='save';
        try{
            $saved=IdeaPress_Snippets::save_unlocked(self::request($c));$s=$saved['snippet'];$backup=$saved['backup_revision_id'];
            $stage='activate';$active=IdeaPress_Snippets::status_unlocked(self::request(array('id'=>$s['id'],'base_hash'=>$s['hash'],'active'=>true,'backup_confirmed'=>true)))['snippet'];
            $stage='cache';$purged=self::caches($c['cache_actions']);$stage='smoke';$smoke=self::smoke($c,$s['id']);$current=IdeaPress_Snippets::read(array('id'=>$s['id']));
            if(!$smoke['ok']||is_wp_error($current)||!$current['active'])throw new RuntimeException('Release health check failed.');
            $stage='verify_current';if(!hash_equals($active['hash'],$current['hash']))throw new RuntimeException('Snippet changed during health check; this release cannot claim the newer version.');
            $receipt=array_merge($receipt,array('deployment_status'=>'active','snippet_id'=>$s['id'],'snippet_hash'=>$current['hash'],'backup_revision_id'=>$backup,'cache_actions'=>$purged,'smoke'=>$smoke));
        }catch(Throwable $e){
            $rolled=false;$rollback_error=null;
            try{if($saved){$now=IdeaPress_Snippets::read(array('id'=>$saved['snippet']['id']));if(is_wp_error($now)||$now['code']!==$c['code']||$now['code_type']!==$c['code_type']||$now['location']!==$c['location']||$now['title']!==$c['title']||$now['priority']!==$c['priority']||($c['location']==='php_hook'&&($now['hook']!==$c['hook']||$now['contexts']!==$c['contexts']||$now['accepted_args']!==$c['accepted_args']))||($active&&!$now['active']&&empty($now['last_error'])))throw new RuntimeException('Snippet changed outside this release; manual recovery required.');
                if($before&&$backup){$restored=IdeaPress_Snippets::save_unlocked(self::request(array('id'=>$now['id'],'base_hash'=>$now['hash'],'revision_id'=>$backup)))['snippet'];if($before['active'])IdeaPress_Snippets::status_unlocked(self::request(array('id'=>$restored['id'],'base_hash'=>$restored['hash'],'active'=>true,'backup_confirmed'=>true)));}
                else IdeaPress_Snippets::status_unlocked(self::request(array('id'=>$now['id'],'base_hash'=>$now['hash'],'active'=>false)));
                self::caches($c['cache_actions']);$rolled=true;
            }}catch(Throwable $failure){$rollback_error=$failure->getMessage();}
            $receipt=array_merge($receipt,array('deployment_status'=>$rolled?'rolled_back':'failed','failure_stage'=>$stage,'snippet_id'=>$saved?$saved['snippet']['id']:null,'backup_revision_id'=>$backup,'error'=>$e->getMessage(),'rollback_error'=>$rollback_error,'manual_recovery_required'=>$rollback_error!==null,'smoke'=>$smoke??null,'cache_actions'=>$purged));
        }
        $receipt['finished']=time();update_option($key,$receipt,false);if($saved)update_post_meta($saved['snippet']['id'],'_ideapress_snippet_smoke',array('at'=>time(),'release_id'=>$request,'status'=>$receipt['deployment_status'],'probe'=>$receipt['smoke']??null));return $receipt;
    });}
}
