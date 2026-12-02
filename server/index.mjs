import {createCollaborationRouter} from './collaboration-routes.mjs';
import {createValidationAssetsRouter} from './collaboration-validation-assets.mjs';
import {createCollaborationWorkflows} from './collaboration-workflows.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { companionOperations, createLiteAppServer, registerSpaFallback } from '@praetor/lite-app-server';
import { createBusinessRouter } from './business.mjs';
import { assistantConfig, companionHandlers } from './companion/operations.mjs';
import {assistantCallbackPath,createWorkbookAssistant} from './workbook-assistant.mjs';
import {executeAssistantPlan} from './workbook-assistant-plan.mjs';
import {createIssueRouter} from './issues.mjs';
import {createUserPermissions} from './user-permissions.mjs';
import {createRulesLibrary} from './rules-library.mjs';
const __dirname=path.dirname(fileURLToPath(import.meta.url));
const distDir=path.join(__dirname,'..','dist');
const {app,dataDir,isProd,resolvedPort}=createLiteAppServer({port:3000,apiPort:4319,distDir,dataDir:process.env.PRAETOR_APP_DATA_DIR,uploadsDir:process.env.PRAETOR_APP_UPLOADS_DIR||path.resolve('validation-uploads')});
const permissions=createUserPermissions({dataDir});
app.use('/api/user-permissions',permissions.router);
const rulesLibrary=createRulesLibrary({dataDir});
const workbookAssistant=createWorkbookAssistant({dataDir,runPlan:executeAssistantPlan,rulesLibrary,permissions});
// The SDK installs a JSON parser in its Express app. Verify signed callbacks
// before entering that app so the signature is computed over the original bytes.
const httpApp=express();
httpApp.post(assistantCallbackPath,express.raw({type:'application/json',limit:'128kb'}),workbookAssistant.callback);
// --- Companion assistant (installed by install-companion.sh, #4278) ----
// Which assistant the page opens: COMPANION_APP_ID, injected by the
// platform once the assistant is published (absent until then).
app.get('/api/assistant', (_req, res) => res.json(assistantConfig()));
// One handler per declared backend operation, in server/companion/operations.mjs.
// Pass your services in: companionHandlers({ orders, users }).
app.use(companionOperations(companionHandlers()));

// The business router has a terminal /api 404; register assistant routes first.
app.use('/api/collaboration',createCollaborationRouter({rules:rulesLibrary}));
// Originals are collected in this app's archive, independently of the dev business database.
app.use('/api/collaboration/assets',createValidationAssetsRouter({dataDir,assetDir:path.resolve('server/data/knowledge-assets')}));
app.use('/api/collaboration',createCollaborationWorkflows({dataDir,permissions}));
app.use('/api/issues',createIssueRouter({dataDir}));
app.use('/api',createBusinessRouter({dataDir,accessMode:'shared',workbookAssistant}));

if(isProd)registerSpaFallback(app,distDir);
httpApp.use(app);
httpApp.listen(resolvedPort,'0.0.0.0',()=>{
 console.log(`[express] api listening on http://0.0.0.0:${resolvedPort}${isProd?' (production, serving '+distDir+')':''}`);
});
