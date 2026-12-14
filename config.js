/* config.js - the one place Labpad is pointed at a server.
 *
 * The Supabase publishable key is meant to be public: it is the same key the
 * page sends with every request, it carries no privileges beyond what the
 * table's row-level policies allow, and it cannot be used to read anything the
 * policies do not open. There is deliberately no service_role key here, and
 * none anywhere in this repository: that key bypasses every policy.
 *
 * Leaving the url empty turns the live half off and the page still works as it
 * did in v6, with threads in this browser and links that carry the thread.
 */
window.LABPAD_CONFIG = {
  supabase: {
    url: 'https://evjgmxnvmllxhhrhtthf.supabase.co',
    key: 'sb_publishable_IwFBaAIYOco_jqPIrGLMQw_0cnLFTUE',
    table: 'threads'
  }
};
