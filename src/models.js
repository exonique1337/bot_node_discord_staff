import { db, now, log, getSetting, setSetting } from "./db.js";

import { hasModeratorRole } from "./access.js";

export function isStaff(interaction) { 
	return interaction.user.id === ownerId || Boolean(db.prepare("SELECT 1 FROM staff WHERE discord_id=?").get(interaction.user.id)); 
}

export async function isModerator(interaction) {
  return hasModeratorRole(interaction, getSetting("moderator_role_id", moderatorRoleId));
}