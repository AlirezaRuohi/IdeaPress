import {defineConfig} from 'playwright/test';
import {loadStagingPlan,stagingViewports} from './scripts/staging-plan.js';
import {resolve} from 'node:path';
const plan=loadStagingPlan(process.env.IDEAPRESS_STAGING_CONFIG);
const output=resolve(process.env.IDEAPRESS_STAGING_OUTPUT||'dist/staging');
export default defineConfig({
 testDir:'./test/staging',testMatch:'*.spec.js',fullyParallel:false,workers:1,retries:0,timeout:60000,
 outputDir:resolve(output,'artifacts'),snapshotPathTemplate:`{testDir}/baselines/${plan.sha256.slice(0,16)}/${process.platform}-${process.arch}/{projectName}/{testFilePath}/{arg}{ext}`,
 updateSnapshots:process.env.IDEAPRESS_STAGING_BASELINE==='1'?'all':'none',
 reporter:[['line'],['html',{outputFolder:resolve(output,'html'),open:'never'}],['json',{outputFile:resolve(output,'results.json')}]],
 expect:{timeout:10000,toHaveScreenshot:{animations:'disabled',caret:'hide',maxDiffPixelRatio:plan.max_diff_pixel_ratio}},
 use:{headless:true,serviceWorkers:'block',locale:'fa-IR',timezoneId:'UTC',colorScheme:'light',reducedMotion:'reduce',deviceScaleFactor:1,trace:'off',screenshot:'only-on-failure',...(process.env.CHROMIUM_PATH?{launchOptions:{executablePath:process.env.CHROMIUM_PATH}}:{})},
 projects:Object.entries(stagingViewports).map(([name,viewport])=>({name,use:{viewport,browserName:'chromium'}}))
});
