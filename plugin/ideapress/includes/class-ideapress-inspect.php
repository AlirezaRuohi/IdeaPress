<?php
if (!defined('ABSPATH')) { exit; }
final class IdeaPress_Inspect {
    public static function outline($r) {
        try {
            $path=(string)$r['path'];
            if($r['source']==='active'){
                if(!preg_match('~^[a-zA-Z0-9_/-][a-zA-Z0-9_./-]*\.(php|js|css|html|json)$~D',$path)||strpos($path,'..')!==false)throw new RuntimeException('Unsafe theme path.');
                $root=realpath(get_stylesheet_directory());$candidate=$root;foreach(explode('/',$path) as $part){$candidate.='/'.$part;if(is_link($candidate))throw new RuntimeException('Symlinks refused.');}
                $file=realpath($candidate);if(!$file||strpos($file,$root.DIRECTORY_SEPARATOR)!==0||!is_file($file)||filesize($file)>500000)throw new RuntimeException('File is missing, outside the theme, or too large.');$content=file_get_contents($file);$hash=hash('sha256',$content);
            }else{$read=IdeaPress_Bridge::read_file($r);if(is_wp_error($read))return $read;$content=$read['content'];$hash=$read['hash'];}
            $extension=strtolower(pathinfo($path,PATHINFO_EXTENSION));$symbols=array();$valid=null;$syntax_error=null;
            if($extension==='php'){
                try{token_get_all($content,TOKEN_PARSE);$valid=true;}catch(ParseError $e){$valid=false;$syntax_error=$e->getMessage();}
                $tokens=token_get_all($content);$count=count($tokens);
                foreach($tokens as $i=>$t){if(!is_array($t))continue;
                    if(in_array($t[0],array(T_FUNCTION,T_CLASS,T_INTERFACE,T_TRAIT,T_ENUM),true)){
                        if($t[0]===T_CLASS&&$i>0&&is_array($tokens[$i-1])&&$tokens[$i-1][0]===T_DOUBLE_COLON)continue;
                        for($j=$i+1;$j<$count&&$j<$i+12;$j++){if(is_array($tokens[$j])&&$tokens[$j][0]===T_STRING){$symbols[]=array('kind'=>strtolower(substr(token_name($t[0]),2)),'name'=>$tokens[$j][1],'line'=>$t[2]);break;}if($tokens[$j]==='('||$tokens[$j]==='{')break;}
                    }
                    if($t[0]===T_STRING&&in_array(strtolower($t[1]),array('add_action','add_filter','do_action','apply_filters'),true))for($j=$i+1;$j<$count&&$j<$i+8;$j++){if(is_array($tokens[$j])&&$tokens[$j][0]===T_CONSTANT_ENCAPSED_STRING){$symbols[]=array('kind'=>'hook','name'=>trim($tokens[$j][1],"\"'"),'call'=>$t[1],'line'=>$t[2]);break;}if($tokens[$j]===')')break;}
                }
            }
            foreach(explode("\n",$content) as $i=>$line){$line=substr($line,0,2000);
                if($extension==='js'&&preg_match('/^\s*(?:export\s+(?:default\s+)?)?(?:(?:async\s+)?function\s+|class\s+|(?:const|let|var)\s+)([\w$]+)/',$line,$m))$symbols[]=array('kind'=>'javascript_declaration','name'=>$m[1],'line'=>$i+1);
                if($extension==='css'&&preg_match('/^\s*([^{}]+)\s*\{/',$line,$m))$symbols[]=array('kind'=>'css_selector','name'=>trim($m[1]),'line'=>$i+1);
                if(in_array($extension,array('html','php'),true)&&preg_match('/<(header|footer|main|nav|section|article)\b([^>]*)>/i',$line,$m))$symbols[]=array('kind'=>'html_section','name'=>strtolower($m[1]),'attributes'=>substr($m[2],0,200),'line'=>$i+1);
                if(count($symbols)>600)break;
            }
            usort($symbols,function($a,$b){return $a['line']<=>$b['line'];});return array('path'=>$path,'source'=>$r['source']?:'draft','hash'=>$hash,'lines'=>substr_count($content,"\n")+1,'symbols'=>array_slice($symbols,0,300),'truncated'=>count($symbols)>300,'php_syntax_valid'=>$valid,'syntax_error'=>$syntax_error,'parser'=>$extension==='php'?'PHP tokenizer; HTML sections are heuristic':'bounded line outline; not a complete AST');
        }catch(Throwable $e){return new WP_Error('ideapress_outline',$e->getMessage(),array('status'=>400));}
    }
    public static function diagnostics() {
        global $wpdb;$cron=_get_cron_array();$due=0;$events=0;
        foreach(is_array($cron)?$cron:array() as $time=>$hooks)foreach($hooks as $hook=>$items){$events+=count($items);if($time<time())$due+=count($items);}
        $autoload=(int)$wpdb->get_var("SELECT COALESCE(SUM(LENGTH(option_value)),0) FROM {$wpdb->options} WHERE autoload IN ('yes','on','auto-on','auto')");
        return array('request'=>IdeaPress_Advanced::diagnostics(),'php_limits'=>array('memory'=>ini_get('memory_limit'),'max_execution_seconds'=>ini_get('max_execution_time'),'upload_max_filesize'=>ini_get('upload_max_filesize')),'cron'=>array('events'=>$events,'due'=>$due,'wp_cron_disabled'=>defined('DISABLE_WP_CRON')&&DISABLE_WP_CRON),'autoload_option_bytes'=>$autoload,'debug_enabled'=>defined('WP_DEBUG')&&WP_DEBUG,'rest_namespaces'=>rest_get_server()->get_namespaces(),'wpcode_active'=>class_exists('WPCode_Snippet'),'scope'=>'Read-only diagnostics; no CPU attribution to individual plugins and no fabricated checksum test.');
    }
}
