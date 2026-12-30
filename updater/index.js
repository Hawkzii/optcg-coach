/* A clock for the site: every three hours it asks Cloudflare Pages to run `npm run cloud` again.
   HOOK is the site's deploy hook. It is a secret: it lives in this Worker's settings, never in this file. */
export default {
  async scheduled(event, env) {
    if (!/^https:\/\/api\.cloudflare\.com\/client\/v4\/pages\/webhooks\/deploy_hooks\/[\w-]+$/.test((env.HOOK || '').trim())) throw Error('HOOK is missing. Add the deploy hook of the optcg-coach site as a secret called HOOK.');
    const r = await fetch(env.HOOK.trim(), { method: 'POST' }); if (!r.ok) throw Error('The site did not take the request: ' + r.status); console.log('update started');
  }
};
