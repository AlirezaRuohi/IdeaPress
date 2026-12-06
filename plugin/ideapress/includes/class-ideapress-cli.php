<?php
if (!defined('ABSPATH')) { exit; }

final class IdeaPress_CLI {
    private static function trusted_file($path,$executable=false) {
        if(!is_string($path)||!preg_match('~^(?:/|[A-Za-z]:[\\\\/])~',$path))return null;
        $real=realpath($path);
        if(!$real||!is_file($real)||!is_readable($real)||($executable&&!is_executable($real)))return null;
        $permissions=fileperms($real);if($permissions!==false&&($permissions&0002)!==0)return null;
        return $real;
    }
    public static function environment() {
        $configured=defined('IDEAPRESS_WP_CLI');$binary=null;$source='none';
        if($configured){$binary=self::trusted_file(IDEAPRESS_WP_CLI);$source='constant';}
        else foreach(array('/usr/local/bin/wp','/usr/bin/wp','/opt/homebrew/bin/wp') as $candidate){$binary=self::trusted_file($candidate);if($binary){$source='standard_path';break;}}
        $via_php=false;
        if($binary){$handle=fopen($binary,'rb');$head=$handle?fread($handle,256):'';if($handle)fclose($handle);$via_php=(bool)preg_match('/\.(phar|php)$/i',$binary)||strpos($head,'<?php')!==false;if(!$via_php&&!is_executable($binary))$binary=null;}
        $php=null;
        if(defined('IDEAPRESS_PHP_CLI'))$php=self::trusted_file(IDEAPRESS_PHP_CLI,true);
        else {
            $candidates=array('/usr/bin/php','/usr/local/bin/php',PHP_BINDIR.'/php','/opt/alt/php'.PHP_MAJOR_VERSION.PHP_MINOR_VERSION.'/usr/bin/php','/usr/local/lsws/lsphp'.PHP_MAJOR_VERSION.PHP_MINOR_VERSION.'/bin/php','/usr/local/lsws/lsphp'.PHP_MAJOR_VERSION.PHP_MINOR_VERSION.'/bin/lsphp');
            if(PHP_SAPI==='cli')array_unshift($candidates,PHP_BINARY);
            foreach(array_unique($candidates) as $candidate){$php=self::trusted_file($candidate,true);if($php)break;}
        }
        if($php&&preg_match('/(?:fpm|cgi)/i',basename($php)))$php=null;
        $missing=array();foreach(array('proc_open','proc_get_status','proc_terminate','proc_close','stream_set_blocking') as $function)if(!function_exists($function))$missing[]=$function;
        $issues=array();if(!$binary)$issues[]=$configured?'Configured WP-CLI file is missing, unreadable or world-writable.':'No trusted WP-CLI executable found in standard system paths; configure IDEAPRESS_WP_CLI.';
        if($via_php&&!$php)$issues[]='Configure IDEAPRESS_PHP_CLI to an actual executable PHP CLI binary.';
        if($missing)$issues[]='The host must enable process functions: '.implode(', ',$missing).'.';
        return array('available'=>(bool)($binary&&(!$via_php||$php)&&!$missing),'configured'=>$configured,'binary'=>$binary,'binary_source'=>$source,'via_php'=>$via_php,'php_binary'=>$php,'execution_verified'=>false,'verification'=>'Use engine=native with an allowlisted core version command to verify this executable; auto/emulated output is not native execution proof.','missing_process_functions'=>$missing,'issues'=>$issues,'requires'=>array('Trusted system WP-CLI, or IDEAPRESS_WP_CLI set by the host administrator','An actual PHP CLI binary for PHP/PHAR launchers; optional IDEAPRESS_PHP_CLI override','Host process functions enabled for native execution; explicit WordPress API emulation is a separate engine'));
    }
}
