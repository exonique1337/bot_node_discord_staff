import { formatMessage } from "./messages.js";

import { currentPeriod } from "./weekly.js";


export function sendReply(interaction, payload) {
  return interaction.reply(formatMessage(payload));
}

export function updateInteraction(interaction, payload) {
  return interaction.update(formatMessage(payload, { clearContent: true }));
}

export function editInteraction(interaction, payload) {
  return interaction.editReply(formatMessage(payload, { clearContent: true }));
}


export function isExpiredInteractionError(error) {
  return error?.code === 10062 || error?.code === 50083;
}

export function steamUrl(value) { 
	return `https://steamcommunity.com/profiles/${value}`; 
}


export function periodStart() { 
	return currentPeriod(); 
}



/*export function reportPreview(data) { 
	return new EmbedBuilder().setTitle("Предпросмотр отчёта").addFields({name:"Тип",value:data.type === "unban" ? "Разблокировка" : "Своя тема"},{name:"Тема",value:data.topic},{name:"Что произошло",value:data.problem || "—"},{name:"Что сделано",value:data.details},{name:"SteamID64 игрока",value:data.steam64 || "Не указан"},{name:"Ветка",value:data.url}).setColor(0x5865f2); 
}*/
