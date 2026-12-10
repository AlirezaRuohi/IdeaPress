export const englishChapters = [
  {id:'start',group:'Getting started',title:'Install or upgrade',page:'connect',steps:[
    'Install IdeaPress Bridge from Add Plugins in WordPress. For native file transfer use Bridge 0.8.0 or later.',
    'For an upgrade, keep your Wrangler configuration, D1 database ID, secret file and encryption key from the previous installation.',
    'Run npm ci, npm run cf:build and npm run cf:deploy. Use npm.cmd in Windows CMD.',
    'Check /health to confirm the active Worker version. Open its base URL to sign into the panel.'
  ]},
  {id:'cloudflare',group:'Getting started',title:'Set up a Cloudflare Worker',page:'connect',steps:[
    'Install Node.js 24.18 or later and npm. Run npm ci and npm run cf:init in the source directory.',
    'Run npx wrangler login, then npx wrangler d1 create ideapress.',
    'Set the database ID and allowed WordPress hostnames in cloudflare/wrangler.jsonc. Separate allowed hostnames with commas.',
    'Build and deploy the Worker, then sign in at its URL with ADMIN_PASSWORD from your private secrets file.'
  ]},
  {id:'wordpress',group:'Getting started',title:'Connect a WordPress site',page:'sites',steps:[
    'Install Bridge, open My sites and enter your public HTTPS WordPress URL.',
    'Choose read-only or management access. Open the authorization link and review the grant in the WordPress dashboard.',
    'Return to IdeaPress and check the connection. WordPress keeps a separate credential for each grant.'
  ]},
  {id:'clients',group:'Getting started',title:'Connect ChatGPT and Codex',page:'connect',steps:[
    'Copy the shared MCP endpoint. In ChatGPT use the custom MCP app setup and authorize the connection.',
    'For Codex use the commands on the connection page, then complete OAuth in your browser.',
    'The panel can export a client ZIP using the selected interface language for its starter prompts.'
  ]},
  {id:'approval',group:'Approvals',title:'Review requests and permissions',page:'approvals',steps:[
    'Open Requests to review proposed changes and their effects.',
    'Confirm sensitive operations in the owner panel or in a compatible in-chat card after enabling inline approvals.',
    'Use Approval settings to enable low-risk actions for a given site and connection. Existing rules on backups and separate approvals stay in effect.'
  ]},
  {id:'media',group:'Content and media',title:'Send an image to WordPress',page:'uploads',steps:[
    'Attach or generate an image in your client and ask IdeaPress to transfer it using the supported file connector.',
    'Use Image upload to select a local file when the client cannot pass it directly. Images must be JPEG, PNG, GIF or WebP and at most 2 MB.',
    'Review the request. The result includes the media ID and any requested featured-image assignment.'
  ]},
  {id:'content',group:'Content and media',title:'Posts, pages, taxonomies and comments',page:'content',steps:[
    'Choose the type of content you want to manage. Search or open an item to edit it.',
    'Check the publication status before proposing a change. Use revisions to inspect older versions and propose a restore.',
    'Use Site settings for global settings and the assistant guide for brand voice and persistent writing instructions.'
  ]},
  {id:'theme',group:'Content and media',title:'Draft themes, files and previews',page:'theme',steps:[
    'Create a separate theme draft and open its files from the panel.',
    'Keep changes in the draft until you review the preview. Have a recent backup before proposing publication.',
    'Use the published result to verify the active theme and find an available rollback.'
  ]},
  {id:'snippets',group:'Content and media',title:'Code snippets and recovery',page:'snippets',steps:[
    'Set the name, code type and location. Save snippets inactive so you can review the saved version.',
    'Review the code and its context before activation. Inspect the operation result for the health check and rollback status.',
    'Set IDEAPRESS_DISABLE_SNIPPETS in wp-config.php to stop snippets during recovery.'
  ]},
  {id:'jobs',group:'Maintenance',title:'Updates and bulk jobs',page:'jobs',steps:[
    'Select sites in Updates to inspect available versions.',
    'Choose targets and create a batch proposal. Review the targets and confirm the backup before approving.',
    'Track progress from Bulk jobs. Pausing or cancelling affects items that have yet to start.'
  ]},
  {id:'usage',group:'Maintenance',title:'Daily quota and history',page:'quota',steps:[
    'Open Quota and connections to check usage and available resources. Daily quotas reset on UTC boundaries.',
    'Storage and per-request processing limits are tracked separately.',
    'Open History to review recorded operations and results for your chosen site.'
  ]},
  {id:'trouble',group:'Maintenance',title:'Troubleshoot common errors',page:'sites',steps:[
    'For WP_ALLOWED_HOSTS errors, update the allowed hostnames in the Worker configuration and deploy it again.',
    'For access errors, check HTTPS, the Bridge installation and the grant scope in My sites.',
    'Check /health for version mismatches. If the client cannot transfer an image, use the device picker in Image upload.'
  ]},
];
