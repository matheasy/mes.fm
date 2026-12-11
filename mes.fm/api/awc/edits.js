// alpinewestcreative.com edits list (Karo's edits / bugs / ideas): the normal /api/edits handler, run for site 'awc'
// (keys awc:edits:*, her origins, picture links on her domain; see api/_site.js). Behind the AWC login in middleware.js.
const handler = require('../edits.js');
const SITE = require('../_site.js');
module.exports = (req, res) => SITE.runAs('awc', () => handler(req, res));
