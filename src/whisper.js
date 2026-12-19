// /msg Bot napisz /tpaccept  ->  bot wpisuje na czacie "/tpaccept"
// Tylko właściciele, bo wiadomość może być komendą wykonywaną z uprawnieniami bota.
const RE = /^(napisz|powiedz|wpisz|say)\s+(.+)$/i;

function handleOwnerWhisper(username, message, config, say) {
  const owners = (config.owners && config.owners.length ? config.owners : [config.ownerUsername || ""])
    .map(o => String(o).toLowerCase());
  if (!owners.includes(String(username).toLowerCase())) return false;
  const m = RE.exec(String(message).trim());
  if (!m) return false;
  say(m[2].slice(0, 250));
  return true;
}

module.exports = { handleOwnerWhisper };
