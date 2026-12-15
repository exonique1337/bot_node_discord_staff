import "dotenv/config";

import { appendFileSync, mkdirSync } from "node:fs";



//Discrod JS library import
import { Client, 
  GatewayIntentBits, 
  Partials, 
  REST, 
  Routes, 
  SlashCommandBuilder, 
  ModalBuilder, 
  TextInputBuilder, 
  TextInputStyle, 
  ActionRowBuilder, 
  EmbedBuilder, 
  ButtonBuilder, 
  ButtonStyle, 
  InteractionContextType, 
  AttachmentBuilder, 
  StringSelectMenuBuilder, 
  MessageFlags 
} from "discord.js";





import { db, now, log, getSetting, setSetting } from "./db.js";

import { currentPeriod, ticketCount, processWeeks, salaryConfig, periodDue } from "./weekly.js";

import { salary } from "./salary.js";

import { loadToken, rememberToken } from "./token.js";

import { hasModeratorRole } from "./access.js";

import { colors, coins, reportResult, formatMessage, brandedEmbed } from "./messages.js";

import { helpEmbeds } from "./help.js";

//defines import (commands)
import { 
  commands, 
  ownerId,
  moderatorRoleId
} from "./defines.js";
//base functions import
import { 
  sendReply, 
  updateInteraction, 
  editInteraction, 
  isExpiredInteractionError,
  steamUrl,
  periodStart,
  //reportPreview
} from "./Core.js";
//Async import function, но будто бы правильнее их разделить по смыслку работы, а не по принципу)
import {
  replyIfPossible,
  safeShowModal

} from "./utilsdiscord.js";
//Models (SQL functions)
import {
  isStaff,
  isModerator
} from "./models.js"

//Configs
const env = process.env;

mkdirSync("logs", { recursive: true });
const logFile = "logs/bot.log";


//Logger and exeption
const writeLog = (level, values) => {
  const line = `[${new Date().toISOString()}] [${level}] ${values.map(value => {
    if (value instanceof Error) return value.stack || value.message;
    if (typeof value === "string") return value;
    try { return JSON.stringify(value); } catch { return String(value); }
  }).join(" ")}\n`;
  try { appendFileSync(logFile, line, "utf8"); } catch {}
};

for (const level of ["log", "warn", "error"]) {
  const original = console[level].bind(console);
  console[level] = (...values) => {
    writeLog(level.toUpperCase(), values);
    original(...values);
  };
}

process.on("unhandledRejection", reason => {
  console.error("Необработанная ошибка Promise", reason);
});
process.on("uncaughtException", error => {
  console.error("Необработанная ошибка процесса", error);
});






//Initilization client
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.DirectMessages], partials: [Partials.Channel] });

//exception
client.on("error", error => {
  if (isExpiredInteractionError(error)) {
    console.warn(`Discord отклонил просроченное взаимодействие (${error.code}).`);
    return;
  }
  console.error("Ошибка Discord-клиента:", error);
});

/*
client.on("messageCreate", async message => {
  if (message.author.bot || message.author.id === ownerId || !message.channel?.isDMBased()) return;
  const content = message.content?.trim() || "[сообщение без текста]";
  const attachments = [...message.attachments.values()].map(file => file.url).join("\n");
  const details = `От: <@${message.author.id}> (${message.author.tag})\n\n${content}${attachments ? `\n\nВложения:\n${attachments}` : ""}`.slice(0, 4000);
  log(message.author.id, "dm_received", ownerId, content.slice(0, 1000));
  try {
    const owner = await client.users.fetch(ownerId);
    await owner.send({embeds:[brandedEmbed({color:colors.primary,title:"📩 Новое сообщение боту",description:"## Входящее обращение\n\n" + details,author:{name:message.author.tag,iconURL:message.author.displayAvatarURL({extension:"png",size:128})},footer:`Входящее обращение • ID ${message.id}`})]});
  } catch (error) { console.error("Не удалось переслать сообщение владельцу:", error); }
});*/



function reportPreview(data) { 
  return new EmbedBuilder().setTitle("Предпросмотр отчёта").addFields({name:"Тип",value:data.type === "unban" ? "Разблокировка" : "Своя тема"},{name:"Тема",value:data.topic},{name:"Что произошло",value:data.problem || "—"},{name:"Что сделано",value:data.details},{name:"SteamID64 игрока",value:data.steam64 || "Не указан"},{name:"Ветка",value:data.url}).setColor(0x5865f2); 
}

//


function setupPanel() {
  const server = getSetting("guild_id", env.GUILD_ID || "не выбран");
  const role = getSetting("moderator_role_id", moderatorRoleId || "не выбрана");
  const cfg = salaryConfig();
  const card = new EmbedBuilder().setColor(0x5865f2).setTitle("⚙️ Настройка бота")
    .setDescription("Выберите сервер и роль модератора, затем настройте доступ Staff и зарплату.")
    .addFields(
      {name:"Сервер",value:server,inline:true},
      {name:"Роль модератора",value:role,inline:true},
      {name:"Закрытие недели",value:`Воскресенье, ${getSetting("close_hour","15")}:00 МСК`,inline:true},
      {name:"Зарплата",value:`Оклад ${cfg.base} 🪙 · норма ${cfg.norm} · премия ${cfg.normBonus} 🪙\nЗа тикет сверх нормы ${cfg.extraRate} 🪙`}
    );
  const controls = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setup:guild:0").setLabel("Сервер").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("setup:role:0").setLabel("Роль модератора").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("setup:staff_add").setLabel("Добавить Staff").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("setup:staff_remove").setLabel("Убрать Staff").setStyle(ButtonStyle.Secondary)
  );
  const more = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("setup:salary").setLabel("Зарплата и норма").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("setup:time").setLabel("Время закрытия").setStyle(ButtonStyle.Secondary)
  );
  return {embeds:[card],components:[controls,more]};
}



function picker(kind, entries, page) {
  const totalPages = Math.max(1, Math.ceil(entries.length / 25));
  page = Math.max(0, Math.min(page, totalPages - 1));
  const options = entries.slice(page * 25, page * 25 + 25).map(item => ({label:item.name.slice(0,100), value:item.id, description:item.id}));
  if (!options.length) return {content:"Список пуст. Проверьте, что бот добавлен на сервер и видит роли.",components:[]};
  const select = new StringSelectMenuBuilder().setCustomId(`setup_select:${kind}`).setPlaceholder(kind === "guild" ? "Выберите сервер" : "Выберите роль модератора").addOptions(options);
  const rows = [new ActionRowBuilder().addComponents(select)];
  if (totalPages > 1) rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`setup:${kind}:${page-1}`).setLabel("Назад").setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
    new ButtonBuilder().setCustomId(`setup:${kind}:${page+1}`).setLabel("Далее").setStyle(ButtonStyle.Secondary).setDisabled(page === totalPages - 1)
  ));
  return {content:`Страница ${page + 1} из ${totalPages}`,components:rows};
}



function setupInput(id, label, value = "") {
  const input = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20);
  if (value !== "") input.setValue(String(value));
  return new ActionRowBuilder().addComponents(input);
}




function pendingConfirmation(actorId, payload, description) {
  const row = db.prepare("INSERT INTO pending_actions(actor_id,payload,created_at) VALUES(?,?,?)").run(actorId,JSON.stringify(payload),now());
  const button = new ButtonBuilder().setCustomId(`confirm_manage:${row.lastInsertRowid}`).setLabel("Подтвердить").setStyle(ButtonStyle.Success);
  return {content:description,components:[new ActionRowBuilder().addComponents(button)],flags:MessageFlags.Ephemeral};
}



function makeReportModal(type, id = "", report = null) {
  const unban = type === "unban";
  const modal = new ModalBuilder().setCustomId(`report:${type}:${id}`).setTitle(unban ? "Разблокировка" : "Своя тема");
  const topic = new TextInputBuilder().setCustomId("topic").setLabel(unban ? "Вид бана" : "Тема тикета").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100);
  const problem = new TextInputBuilder().setCustomId("problem").setLabel("Что произошло").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000);
  const details = new TextInputBuilder().setCustomId("details").setLabel("Что сделал модератор и результат").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000);
  const steam = new TextInputBuilder().setCustomId("steam64").setLabel("SteamID64 игрока, необязательно").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(17);
  if (report) { topic.setValue(report.topic); if (report.problem) problem.setValue(report.problem); details.setValue(report.details); if (report.steam64) steam.setValue(report.steam64); }
  modal.addComponents(new ActionRowBuilder().addComponents(topic));
  if (!unban) modal.addComponents(new ActionRowBuilder().addComponents(problem));
  return modal.addComponents(new ActionRowBuilder().addComponents(details),new ActionRowBuilder().addComponents(steam));
}





client.once("clientReady", async () => {
  const rest = new REST({ version: "10" }).setToken(client.token);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
  const configuredGuild = getSetting("guild_id", env.GUILD_ID);
  if (configuredGuild && client.guilds.cache.has(configuredGuild)) {
    await rest.put(Routes.applicationGuildCommands(client.user.id, configuredGuild), { body: commands });
    console.log(`Команды зарегистрированы на сервере ${configuredGuild}`);
  }
  console.log(`Logged in as ${client.user.tag}`);
  client.user.setPresence({
    activities: [{ name: "Counter-Strike: Global Offensive", type: 0 }],
    status: "dnd"
  });
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await processWeeks(client); } catch (error) { console.error("Ошибка недельного расчёта:", error); }
    finally { running = false; }
  };
  await tick();
  setInterval(tick, 60000);
});





client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "help") {
        if (!interaction.channel?.isDMBased()) return sendReply(interaction, {content:"Откройте справку в личных сообщениях с ботом.",flags:MessageFlags.Ephemeral});
        return sendReply(interaction, {embeds:helpEmbeds({staff:isStaff(interaction),owner:interaction.user.id === ownerId}),flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "overview") {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Доступно Staff в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const period = currentPeriod();
        const users = db.prepare("SELECT discord_id,steam64,status FROM users WHERE status IN ('approved','inactive') ORDER BY discord_id").all();
        const rows = users.filter(user => user.status === "approved" || ticketCount(user.discord_id,period) > 0).map(user=>{
          const tickets = ticketCount(user.discord_id,period);
          const warnings = db.prepare("SELECT count FROM warnings WHERE discord_id=? AND period_start=?").get(user.discord_id,period)?.count ?? 0;
          return `${user.discord_id};${user.steam64};${tickets};${warnings};${salary(tickets,warnings,salaryConfig()).total}`;
        });
        return sendReply(interaction, {content:`Текущая статистика с ${period}`,files:[new AttachmentBuilder(Buffer.from("\ufeffDiscord ID;SteamID64;Тикеты;Предупреждения;Зарплата\r\n"+rows.join("\r\n"),"utf8"),{name:"current.csv"})],flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "audit") {
        if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Журнал доступен владельцу в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const rows = db.prepare("SELECT created_at,actor_id,action,target_id,details FROM audit_log WHERE created_at >= ? ORDER BY id DESC LIMIT 5000").all(new Date(Date.now()-90*86400000).toISOString());
        const text = rows.map(row=>JSON.stringify(row)).join("\n") || "Журнал пуст.";
        return sendReply(interaction, {files:[new AttachmentBuilder(Buffer.from(text,"utf8"),{name:"audit.jsonl"})],flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "export") {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Выгрузка доступна Staff в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const period = interaction.options.getString("period") || db.prepare("SELECT MAX(period_start) AS period FROM weekly_results").get().period;
        const rows = period ? db.prepare("SELECT * FROM weekly_results WHERE period_start=? ORDER BY discord_id").all(period) : [];
        if (!rows.length) return sendReply(interaction, {content:"Итоги периода не найдены.",flags:MessageFlags.Ephemeral});
        const csv = ["Discord ID;Никнейм;SteamID64;Тикеты;Предупреждения;Оклад;Премия;Штраф;Итог;Статус;Дата закрытия", ...rows.map(row => [row.discord_id,`"${row.display_name.replaceAll('"','""')}"`,`="${row.steam64}"`,row.tickets,row.warnings,row.base,row.bonus,row.penalty,row.total,"Выдано",row.period_end].join(";"))].join("\r\n");
        return sendReply(interaction, {content:`Итоги периода ${period}`,files:[new AttachmentBuilder(Buffer.from("\ufeff"+csv,"utf8"),{name:"weekly.csv"})],flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "export_staff") {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Выгрузка доступна Staff в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const period = interaction.options.getString("period") || currentPeriod();
        const rows = db.prepare(`
          SELECT r.id, r.discord_id, COALESCE(u.display_name, '') AS moderator,
                 r.sent_at, r.thread_url, r.report_type, r.topic, r.problem,
                 r.details, r.steam64
          FROM reports r
          LEFT JOIN users u ON u.discord_id = r.discord_id
          WHERE r.period_start = ? AND r.status = 'sent'
          ORDER BY r.sent_at, r.id
        `).all(period);
        const csvValue = value => `"${String(value ?? "").replaceAll('"', '""').replaceAll("\r", " ").replaceAll("\n", " ")}"`;
        const header = ["Модератор","Discord ID","Дата закрытия","Ссылка на ветку","Тип","Тема","Причина закрытия","Итог действий","SteamID64"];
        const lines = rows.map(row => [row.moderator, row.discord_id, row.sent_at ? new Date(row.sent_at).toLocaleString("ru-RU", {timeZone:"Europe/Moscow"}) : "", row.thread_url, row.report_type, row.topic, row.problem, row.details, row.steam64].map(csvValue).join(";"));
        const csv = [header.map(csvValue).join(";"), ...lines].join("\r\n");
        return sendReply(interaction, {content:`Закрытые тикеты за период ${period}: ${rows.length}`,files:[new AttachmentBuilder(Buffer.from("\ufeff" + csv,"utf8"),{name:"staff-tickets.csv"})],flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "settings") {
        if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Настройки доступны владельцу в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const option = interaction.options.getString("option");
        const value = interaction.options.getString("value");
        if (option === "show") {
          const cfg = salaryConfig();
          return sendReply(interaction, {content:`Сервер: ${getSetting("guild_id",env.GUILD_ID || "не указан")}\nРоль модератора: ${getSetting("moderator_role_id",moderatorRoleId || "не указана")}\nЗакрытие: воскресенье, ${getSetting("close_hour","15")}:00 МСК\nОклад: ${cfg.base} 🪙\nНорма: ${cfg.norm}\nПремия за норму: ${cfg.normBonus} 🪙\nЗа тикет сверх нормы: ${cfg.extraRate} 🪙\nЗа предупреждение: ${cfg.warningPenalty} 🪙\nМинимум: ${cfg.minimum} 🪙\nПри нуле тикетов: ${cfg.zeroTickets} 🪙\nВладелец: ${ownerId}`,flags:MessageFlags.Ephemeral});
        }
        if (option === "close_hour" && !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(value ?? "")) return sendReply(interaction, {content:"Укажите час от 0 до 23.",flags:MessageFlags.Ephemeral});
        if (option.startsWith("salary_") && (!/^\d{1,9}$/.test(value ?? "") || (option === "salary_norm" && Number(value) === 0))) return sendReply(interaction, {content:"Укажите допустимое число, норма должна быть больше нуля.",flags:MessageFlags.Ephemeral});
        if (["guild_id","moderator_role_id"].includes(option) && !/^\d{17,20}$/.test(value ?? "")) return sendReply(interaction, {content:"Укажите корректный Discord ID.",flags:MessageFlags.Ephemeral});
        const pending = db.prepare("INSERT INTO pending_actions(actor_id,payload,created_at) VALUES(?,?,?)").run(interaction.user.id,JSON.stringify({action:"set_config",target:option,value,reason:"Изменение настроек"}),now());
        const button = new ButtonBuilder().setCustomId(`confirm_manage:${pending.lastInsertRowid}`).setLabel("Подтвердить").setStyle(ButtonStyle.Danger);
          return sendReply(interaction, {content:`Изменить настройку ${option} на ${value} для текущей недели?`,components:[new ActionRowBuilder().addComponents(button)],flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "broadcast") {
        if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Рассылка доступна только владельцу в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const modal = new ModalBuilder().setCustomId("broadcast_modal").setTitle("Новая рассылка");
        const text = new TextInputBuilder().setCustomId("text").setLabel("Текст новости").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(4000);
        return safeShowModal(interaction, modal.addComponents(new ActionRowBuilder().addComponents(text)));
      }
      if (interaction.commandName === "health") {
        if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Команда доступна только владельцу в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const period = currentPeriod();
        const latest = db.prepare("SELECT period_start,period_end,COUNT(*) AS people,SUM(tickets) AS tickets FROM weekly_results GROUP BY period_start,period_end ORDER BY period_end DESC LIMIT 1").get();
        const dbCheck = db.prepare("SELECT 1 AS ok").get()?.ok === 1;
        return sendReply(interaction, {content:`Состояние бота\nDiscord: ${client.isReady() ? "подключён" : "не подключён"}\nБаза данных: ${dbCheck ? "доступна" : "ошибка"}\nТекущий период: ${period}\nПоследний расчёт: ${latest ? `${latest.period_start} — ${latest.period_end}, сотрудников: ${latest.people}, тикетов: ${latest.tickets}` : "ещё не выполнялся"}\nРезервная копия: ${getSetting("backup_pending") ? "ожидает обработки" : "готова"}`,flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "preview_salary") {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Команда доступна Staff в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const period = currentPeriod();
        const rows = db.prepare("SELECT discord_id,display_name FROM users WHERE status IN ('approved','inactive') ORDER BY display_name,discord_id").all();
        const lines = rows.map(user => { const tickets = ticketCount(user.discord_id, period); const warnings = db.prepare("SELECT count FROM warnings WHERE discord_id=? AND period_start=?").get(user.discord_id,period)?.count ?? 0; return `<@${user.discord_id}> — ${tickets} тикетов, ${salary(tickets,warnings,salaryConfig()).total} 🪙`; });
        return sendReply(interaction, {content:`Предварительный расчёт текущей недели\n${lines.join("\n") || "Нет сотрудников"}`,flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "manage") {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Действие доступно Staff в личных сообщениях.",flags:MessageFlags.Ephemeral});
        return await manage(interaction);
      }
      if (interaction.commandName === "staff") {
        if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Действие доступно владельцу в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const id = interaction.options.getString("user_id");
        if (!/^\d{17,20}$/.test(id)) return sendReply(interaction, {content:"Укажите Discord ID пользователя.",flags:MessageFlags.Ephemeral});
        const access = interaction.options.getBoolean("access");
        const pending = db.prepare("INSERT INTO pending_actions(actor_id,payload,created_at) VALUES(?,?,?)").run(interaction.user.id,JSON.stringify({action:"staff_access",target:id,value:access,reason:"Изменение доступа"}),now());
        const button = new ButtonBuilder().setCustomId(`confirm_manage:${pending.lastInsertRowid}`).setLabel("Подтвердить").setStyle(ButtonStyle.Danger);
        return sendReply(interaction, {content:`Подтвердите ${access ? "выдачу" : "снятие"} прав Staff для <@${id}>.`,components:[new ActionRowBuilder().addComponents(button)],flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "approve") {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Действие доступно Staff в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const id = interaction.options.getString("user_id");
        const result = db.prepare("UPDATE users SET status='approved',updated_at=? WHERE discord_id=? AND status='pending'").run(now(),id);
        if (!result.changes) return sendReply(interaction, {content:"Заявка не найдена.",flags:MessageFlags.Ephemeral});
        log(interaction.user.id,"registration_approved",id,null);
        const user = await client.users.fetch(id).catch(()=>null);
        await user?.send(formatMessage("Ваша регистрация подтверждена Staff.")).catch(()=>{});
        return sendReply(interaction, {content:`Регистрация <@${id}> подтверждена.`,flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "menu") {
        if (!interaction.channel?.isDMBased()) return sendReply(interaction, {content:"Откройте личные сообщения с ботом.",flags:MessageFlags.Ephemeral});
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("register").setLabel("Регистрация модератора").setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId("profile").setLabel("Мой профиль").setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId("history").setLabel("История недель").setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId("ranking").setLabel("Рейтинги").setStyle(ButtonStyle.Secondary));
        if (isStaff(interaction)) row.addComponents(new ButtonBuilder().setCustomId("staff_menu").setLabel("Меню Staff").setStyle(ButtonStyle.Success));
        const helpRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("help:show").setLabel("📘 Помощь").setStyle(ButtonStyle.Secondary));
        if (interaction.user.id === ownerId) helpRow.addComponents(new ButtonBuilder().setCustomId("setup:home").setLabel("⚙️ Настройки бота").setStyle(ButtonStyle.Primary));
        const rows = [row, helpRow];
        return sendReply(interaction, {embeds:[{color:colors.primary,title:"🛡️ Staff • Личный кабинет",description:"Управляйте профилем и следите за результатами недели.",footer:{text:"Выберите действие с помощью кнопок"}}],components:rows,flags:MessageFlags.Ephemeral});
      }
      if (interaction.commandName === "close_ticket") {
        if (periodDue()) return sendReply(interaction, {content:"Идёт закрытие недели. Попробуйте через минуту.",flags:MessageFlags.Ephemeral});
        if (!interaction.inGuild() || !interaction.channel?.isThread()) return sendReply(interaction, {content:"Команду можно использовать только внутри ветки тикета.",flags:MessageFlags.Ephemeral});
        const configuredGuild = getSetting("guild_id",env.GUILD_ID);
        if (!configuredGuild || interaction.guildId !== configuredGuild) return sendReply(interaction, {content:"Этот сервер не настроен для бота.",flags:MessageFlags.Ephemeral});
        if (!(await isModerator(interaction))) return sendReply(interaction, {content:`У вас нет настроенной роли модератора (ID ${getSetting("moderator_role_id", moderatorRoleId || "не задан")}). Владелец может выбрать роль в личном меню бота.`,flags:MessageFlags.Ephemeral});
        const user = db.prepare("SELECT * FROM users WHERE discord_id=? AND status='approved'").get(interaction.user.id);
        if (!user) return sendReply(interaction, {content:"Сначала зарегистрируйтесь и дождитесь подтверждения Staff через личные сообщения бота.",flags:MessageFlags.Ephemeral});
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("form:custom").setLabel("Своя тема").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("form:unban").setLabel("Разблокировка").setStyle(ButtonStyle.Secondary)
        );
        return sendReply(interaction, {content:"Выберите вид отчёта.",components:[row],flags:MessageFlags.Ephemeral});
      }
    }
    if (interaction.isButton()) {
      if (interaction.customId.startsWith("broadcast_edit:") || interaction.customId.startsWith("broadcast_send:")) {
        if (interaction.user.id !== ownerId || !interaction.channel?.isDMBased()) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
        const id = Number(interaction.customId.split(":")[1]);
        const pending = db.prepare("SELECT * FROM pending_actions WHERE id=? AND actor_id=?").get(id, ownerId);
        if (!pending || Date.now() - new Date(pending.created_at).getTime() > 600000) return updateInteraction(interaction, {content:"Предпросмотр рассылки истёк.",components:[]});
        const payload = JSON.parse(pending.payload);
        if (interaction.customId.startsWith("broadcast_edit:")) {
          const modal = new ModalBuilder().setCustomId(`broadcast_modal:${id}`).setTitle("Редактировать новость");
          const text = new TextInputBuilder().setCustomId("text").setLabel("Текст новости").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(4000).setValue(payload.text);
          return safeShowModal(interaction, modal.addComponents(new ActionRowBuilder().addComponents(text)));
        }
        await interaction.deferUpdate();
        const recipients = db.prepare("SELECT discord_id FROM users WHERE status IN ('approved','inactive')").all();
        let sent = 0;
        let failed = 0;
        for (const {discord_id} of recipients) {
          const user = await client.users.fetch(discord_id).catch(() => null);
          if (!user) continue;
          try { await user.send({embeds:[brandedEmbed({color:colors.primary,title:"📢 Новость Staff",description:payload.text,author:{name:"Ticket Control Center"},footer:"Официальное объявление Staff"})]}); sent++; }
          catch (error) { failed++; console.error(`Не удалось отправить новость ${discord_id}:`, error); }
        }
        db.prepare("DELETE FROM pending_actions WHERE id=?").run(id);
        log(ownerId,"broadcast_sent",null,JSON.stringify({sent,failed,total:recipients.length,text:payload.text}));
        return editInteraction(interaction, {content:`Рассылка завершена. Доставлено: ${sent}. Не доставлено: ${failed}. Всего: ${recipients.length}.`,components:[]});
      }
      if (interaction.customId === "help:show") {
        if (!interaction.channel?.isDMBased()) return sendReply(interaction, {content:"Откройте справку в личных сообщениях с ботом.",flags:MessageFlags.Ephemeral});
        return sendReply(interaction, {embeds:helpEmbeds({staff:isStaff(interaction),owner:interaction.user.id === ownerId}),flags:MessageFlags.Ephemeral});
      }
      if (interaction.customId.startsWith("setup:")) {
        if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Настройки доступны владельцу в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const [, action, pageText] = interaction.customId.split(":");
        const page = Number(pageText) || 0;
        if (action === "home") return sendReply(interaction, {...setupPanel(),flags:MessageFlags.Ephemeral});
        if (action === "guild") return sendReply(interaction, {...picker("guild", [...client.guilds.cache.values()].map(guild => ({id:guild.id,name:guild.name})),page),flags:MessageFlags.Ephemeral});
        if (action === "role") {
          const guildId = getSetting("guild_id",env.GUILD_ID);
          const guild = guildId && client.guilds.cache.get(guildId);
          if (!guild) return sendReply(interaction, {content:"Сначала выберите сервер в настройках.",flags:MessageFlags.Ephemeral});
          const roles = await guild.roles.fetch();
          const entries = [...roles.values()].filter(role => role.id !== guild.id).sort((a,b) => b.position-a.position).map(role => ({id:role.id,name:role.name}));
          return sendReply(interaction, {...picker("role",entries,page),flags:MessageFlags.Ephemeral});
        }
        if (action === "staff_add" || action === "staff_remove") {
          const modal = new ModalBuilder().setCustomId(`setup_modal:${action}`).setTitle(action === "staff_add" ? "Добавить Staff" : "Убрать Staff");
          return safeShowModal(interaction, modal.addComponents(setupInput("user_id","Discord ID пользователя")));
        }
        if (action === "salary") {
          const cfg = salaryConfig();
          const modal = new ModalBuilder().setCustomId("setup_modal:salary").setTitle("Зарплата и норма");
          return safeShowModal(interaction, modal.addComponents(setupInput("base","Оклад",cfg.base),setupInput("norm","Норма тикетов",cfg.norm),setupInput("bonus","Премия за норму",cfg.normBonus),setupInput("extra","За тикет сверх нормы",cfg.extraRate)));
        }
        if (action === "time") {
          const modal = new ModalBuilder().setCustomId("setup_modal:time").setTitle("Время закрытия недели");
          return safeShowModal(interaction, modal.addComponents(setupInput("hour","Час воскресенья по МСК, от 0 до 23",getSetting("close_hour","15"))));
        }
      }
      if (interaction.customId.startsWith("form:")) {
        if (!interaction.inGuild() || !interaction.channel?.isThread() || !(await isModerator(interaction))) return sendReply(interaction, {content:"Команда доступна модератору в ветке.",flags:MessageFlags.Ephemeral});
        if (!db.prepare("SELECT 1 FROM users WHERE discord_id=? AND status='approved'").get(interaction.user.id)) return sendReply(interaction, {content:"Регистрация не подтверждена.",flags:MessageFlags.Ephemeral});
        return safeShowModal(interaction, makeReportModal(interaction.customId.split(":")[1]));
      }
      if (interaction.customId.startsWith("confirm_manage:")) {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
        const id = Number(interaction.customId.split(":")[1]);
        const pending = db.prepare("SELECT * FROM pending_actions WHERE id=? AND actor_id=?").get(id,interaction.user.id);
        if (!pending || Date.now() - new Date(pending.created_at).getTime() > 600000) return sendReply(interaction, {content:"Подтверждение истекло. Повторите действие.",flags:MessageFlags.Ephemeral});
        db.prepare("DELETE FROM pending_actions WHERE id=?").run(id);
        return await manage(interaction,JSON.parse(pending.payload),true);
      }
      if (interaction.customId.startsWith("approve_user:")) {
        if (!interaction.channel?.isDMBased() || !isStaff(interaction)) return sendReply(interaction, {content:"Подтверждение доступно Staff в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const id = interaction.customId.split(":")[1];
        const result = db.prepare("UPDATE users SET status='approved',updated_at=? WHERE discord_id=? AND status='pending'").run(now(),id);
        if (!result.changes) return sendReply(interaction, {content:"Заявка уже обработана или не найдена.",flags:MessageFlags.Ephemeral});
        log(interaction.user.id,"registration_approved",id,null);
        await updateInteraction(interaction, {content:`Регистрация <@${id}> подтверждена.`,components:[]});
        const user = await client.users.fetch(id).catch(()=>null);
        await user?.send(formatMessage("Ваша регистрация подтверждена Staff.")).catch(()=>{});
        return;
      }
      if (interaction.customId === "register") {
        const modal = new ModalBuilder().setCustomId("register_modal").setTitle("Регистрация модератора");
        const steam = new TextInputBuilder().setCustomId("steam64").setLabel("Ваш SteamID64").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(17);
        return safeShowModal(interaction, modal.addComponents(new ActionRowBuilder().addComponents(steam)));
      }
      if (interaction.customId === "history") {
        if (!interaction.channel?.isDMBased()) return sendReply(interaction, {content:"Откройте меню в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const rows = db.prepare("SELECT period_start,period_end,tickets,total FROM weekly_results WHERE discord_id=? ORDER BY period_start DESC LIMIT 10").all(interaction.user.id);
        const lines = rows.map(row => `${new Date(row.period_end).toLocaleDateString("ru-RU",{timeZone:"Europe/Moscow"})}: ${row.tickets} тикетов, ${row.total} 🪙`);
        return sendReply(interaction, {content:lines.length ? `Последние недели:\n${lines.join("\n")}` : "Завершённых недель пока нет.",flags:MessageFlags.Ephemeral});
      }
      if (interaction.customId === "ranking") {
        if (!interaction.channel?.isDMBased()) return sendReply(interaction, {content:"Откройте меню в личных сообщениях.",flags:MessageFlags.Ephemeral});
        const users = db.prepare("SELECT discord_id FROM users WHERE status='approved'").all();
        const current = users.map(user => ({id:user.discord_id,count:ticketCount(user.discord_id,currentPeriod())})).sort((a,b)=>b.count-a.count).slice(0,10);
        const records = db.prepare("SELECT discord_id, MAX(tickets) AS count FROM weekly_results GROUP BY discord_id ORDER BY count DESC LIMIT 10").all();
        const format = entries => entries.map((entry,index)=>`${index+1}. <@${entry.id ?? entry.discord_id}> — ${entry.count}`).join("\n") || "Нет данных";
        return sendReply(interaction, {content:`Текущая неделя\n${format(current)}\n\nРекорды за завершённую неделю\n${format(records)}`,flags:MessageFlags.Ephemeral});
      }
      if (interaction.customId === "staff_menu") {
        if (!isStaff(interaction)) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
        const pending = db.prepare("SELECT discord_id, steam64 FROM users WHERE status='pending'").all();
        const lines = pending.slice(0,10).map(u => `<@${u.discord_id}> — ${u.steam64}`).join("\n") || "Нет заявок";
        const active = db.prepare("SELECT discord_id FROM users WHERE status='approved' ORDER BY discord_id").all();
        const inactive = db.prepare("SELECT COUNT(*) AS n FROM users WHERE status='inactive'").get().n;
        const members = active.slice(0,15).map(u=>`<@${u.discord_id}>`).join(", ") || "Нет";
        return sendReply(interaction, {content:`Ожидают подтверждения:\n${lines}\nДля подтверждения используйте /approve user_id.\n\nАктивных модераторов: ${active.length}, инактив: ${inactive}\n${members}\nУправление: /manage. Выгрузка: /export.`,flags:MessageFlags.Ephemeral});
      }
      if (interaction.customId === "profile") {
        const u = db.prepare("SELECT * FROM users WHERE discord_id=?").get(interaction.user.id);
        if (!u) return sendReply(interaction, {content:"Регистрация ещё не отправлена.",flags:MessageFlags.Ephemeral});
        const tickets = ticketCount(interaction.user.id,currentPeriod());
        const warnings = db.prepare("SELECT count FROM warnings WHERE discord_id=? AND period_start=?").get(interaction.user.id,currentPeriod())?.count ?? 0;
        const result = salary(tickets,warnings,salaryConfig());
        const recent = db.prepare("SELECT id,topic FROM reports WHERE discord_id=? AND status='sent' ORDER BY id DESC LIMIT 5").all(interaction.user.id);
        const record = db.prepare("SELECT MAX(tickets) AS n FROM weekly_results WHERE discord_id=?").get(interaction.user.id).n;
        return sendReply(interaction, {embeds:[{color:colors.primary,title:"👤 Профиль модератора",description:`[Steam-профиль](${u.steam_url}) • SteamID64: \`${u.steam64}\``,fields:[{name:"Статус",value:u.status === "approved" ? "🟢 Активен" : u.status === "inactive" ? "⚪ Инактив" : "🟡 Ожидает подтверждения",inline:true},{name:"🎫 Тикеты",value:`**${tickets}**`,inline:true},{name:"🎯 Норма",value:`${Math.min(tickets,salaryConfig().norm)} / ${salaryConfig().norm}`,inline:true},{name:"💰 Предварительная зарплата",value:`**${coins(result.total)}**`,inline:true},{name:"⚠️ Предупреждения",value:String(warnings),inline:true},{name:"🏆 Рекорд за неделю",value:record === null ? "Пока нет данных" : String(record),inline:true},{name:"📝 Последние отчёты",value:recent.map(item=>`#${item.id} ${item.topic}`).join("\n").slice(0,1024) || "Пока нет отчётов"}],footer:{text:"Staff • Текущая неделя"}}],flags:MessageFlags.Ephemeral});
      }
      if (interaction.customId.startsWith("send:")) return await sendReport(interaction, Number(interaction.customId.split(":")[1]));
      if (interaction.customId.startsWith("cancel:")) {
        const id = Number(interaction.customId.split(":")[1]);
        db.prepare("UPDATE reports SET status='cancelled',cancelled_at=? WHERE id=? AND discord_id=? AND status='draft'").run(now(),id,interaction.user.id);
        return updateInteraction(interaction, {content:"Отчёт отменён. Ветка осталась без изменений.",embeds:[],components:[]});
      }
      if (interaction.customId.startsWith("edit:")) {
        const id = Number(interaction.customId.split(":")[1]);
        if (!interaction.inGuild() || !interaction.channel?.isThread() || !(await isModerator(interaction)) || interaction.guildId !== getSetting("guild_id",env.GUILD_ID)) return updateInteraction(interaction, {content:"Доступ к отправке отчёта недоступен.",embeds:[],components:[]});
        const report = db.prepare("SELECT * FROM reports WHERE id=? AND discord_id=? AND status='draft'").get(id,interaction.user.id);
        if (!report || report.period_start !== currentPeriod()) return sendReply(interaction, {content:"Отчёт недоступен.",flags:MessageFlags.Ephemeral});
        return safeShowModal(interaction, makeReportModal(report.report_type,id,report));
      }
    }
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith("setup_select:")) {
      if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
      const kind = interaction.customId.split(":")[1];
      const value = interaction.values[0];
      if (kind === "guild" && !client.guilds.cache.has(value)) return sendReply(interaction, {content:"Бот больше не находится на этом сервере.",flags:MessageFlags.Ephemeral});
      if (kind === "role") {
        const guild = client.guilds.cache.get(getSetting("guild_id",env.GUILD_ID));
        if (!guild || !(await guild.roles.fetch(value))) return sendReply(interaction, {content:"Роль не найдена на выбранном сервере.",flags:MessageFlags.Ephemeral});
      }
      const target = kind === "guild" ? "guild_id" : "moderator_role_id";
      return sendReply(interaction, pendingConfirmation(interaction.user.id,{action:"set_config",target,value,reason:"Настройка"},`Подтвердите выбор ${kind === "guild" ? "сервера" : "роли модератора"} с ID ${value}.`));
    }
    if (interaction.isModalSubmit()) {
      if (interaction.customId === "broadcast_modal" || interaction.customId.startsWith("broadcast_modal:")) {
        if (interaction.user.id !== ownerId || !interaction.channel?.isDMBased()) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
        const text = interaction.fields.getTextInputValue("text").trim();
        if (!text) return sendReply(interaction, {content:"Текст новости не может быть пустым.",flags:MessageFlags.Ephemeral});
        const oldId = interaction.customId.split(":")[1];
        if (oldId) db.prepare("DELETE FROM pending_actions WHERE id=? AND actor_id=?").run(Number(oldId), ownerId);
        const pending = db.prepare("INSERT INTO pending_actions(actor_id,payload,created_at) VALUES(?,?,?)").run(ownerId,JSON.stringify({action:"broadcast",text}),now());
        const controls = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`broadcast_edit:${pending.lastInsertRowid}`).setLabel("Редактировать").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`broadcast_send:${pending.lastInsertRowid}`).setLabel("Отправить всем").setStyle(ButtonStyle.Success)
        );
        return sendReply(interaction, {content:"Предпросмотр новости:",embeds:[{color:colors.primary,title:"📢 Новость Staff",description:text,footer:{text:"Проверьте текст перед отправкой"}}],components:[controls],flags:MessageFlags.Ephemeral});
      }
      if (interaction.customId.startsWith("setup_modal:")) {
        if (!interaction.channel?.isDMBased() || interaction.user.id !== ownerId) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
        const action = interaction.customId.split(":")[1];
        if (action === "staff_add" || action === "staff_remove") {
          const target = interaction.fields.getTextInputValue("user_id").trim();
          if (!/^\d{17,20}$/.test(target)) return sendReply(interaction, {content:"Укажите числовой Discord ID пользователя.",flags:MessageFlags.Ephemeral});
          const value = action === "staff_add";
          return sendReply(interaction, pendingConfirmation(interaction.user.id,{action:"staff_access",target,value,reason:"Настройка"},`Подтвердите ${value ? "выдачу" : "снятие"} доступа Staff для <@${target}>.`));
        }
        if (action === "time") {
          const value = interaction.fields.getTextInputValue("hour").trim();
          if (!/^(?:[0-9]|1[0-9]|2[0-3])$/.test(value)) return sendReply(interaction, {content:"Укажите целый час от 0 до 23.",flags:MessageFlags.Ephemeral});
          return sendReply(interaction, pendingConfirmation(interaction.user.id,{action:"set_config",target:"close_hour",value,reason:"Настройка"},`Закрывать неделю в воскресенье в ${value}:00 МСК для текущей недели?`));
        }
        if (action === "salary") {
          const mapping = {base:"salary_base",norm:"salary_norm",bonus:"salary_norm_bonus",extra:"salary_extra_rate"};
          const values = {};
          for (const [field,key] of Object.entries(mapping)) {
            const value = interaction.fields.getTextInputValue(field).trim();
            if (!/^\d{1,9}$/.test(value) || (field === "norm" && Number(value) === 0)) return sendReply(interaction, {content:"Укажите целые неотрицательные суммы и норму больше нуля.",flags:MessageFlags.Ephemeral});
            values[key] = value;
          }
          return sendReply(interaction, pendingConfirmation(interaction.user.id,{action:"set_salary",target:"salary",value:values,reason:"Настройка"},`Для текущей недели:\nОклад: ${values.salary_base} 🪙\nНорма: ${values.salary_norm}\nПремия: ${values.salary_norm_bonus} 🪙\nСверх нормы: ${values.salary_extra_rate} 🪙 за тикет. Подтвердить?`));
        }
      }
      if (interaction.customId === "register_modal") {
        const steam64 = interaction.fields.getTextInputValue("steam64");
        if (!/^\d{17}$/.test(steam64)) return sendReply(interaction, {content:"SteamID64 должен содержать ровно 17 цифр.",flags:MessageFlags.Ephemeral});
        const existing = db.prepare("SELECT discord_id FROM users WHERE steam64=?").get(steam64);
        if (existing && existing.discord_id !== interaction.user.id) return sendReply(interaction, {content:"Этот SteamID64 уже привязан к другому пользователю.",flags:MessageFlags.Ephemeral});
        const registered = db.prepare("SELECT status FROM users WHERE discord_id=?").get(interaction.user.id);
        if (registered?.status === "approved" || registered?.status === "inactive") return sendReply(interaction, {content:"Вы уже зарегистрированы. Изменить SteamID64 может Staff.",flags:MessageFlags.Ephemeral});
        db.prepare("INSERT INTO users(discord_id,steam64,steam_url,status,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(discord_id) DO UPDATE SET steam64=excluded.steam64,steam_url=excluded.steam_url,status='pending',updated_at=excluded.updated_at").run(interaction.user.id,steam64,steamUrl(steam64),"pending",now(),now());
        db.prepare("UPDATE users SET display_name=? WHERE discord_id=?").run(interaction.user.globalName || interaction.user.username,interaction.user.id);
        log(interaction.user.id,"registration_submitted",interaction.user.id,steam64);
        await interaction.deferReply({flags:MessageFlags.Ephemeral});
        const recipients = new Set([ownerId, ...db.prepare("SELECT discord_id FROM staff").all().map(row => row.discord_id)]);
        for (const id of recipients) {
          const staff = await client.users.fetch(id).catch(()=>null);
          const approve = new ButtonBuilder().setCustomId(`approve_user:${interaction.user.id}`).setLabel("Подтвердить модератора").setStyle(ButtonStyle.Success);
          await staff?.send({embeds:[{color:colors.primary,title:"📩 Заявка модератора",description:`**Discord**\n<@${interaction.user.id}>\n\n**SteamID64**\n\`${steam64}\`\n[Открыть Steam-профиль](${steamUrl(steam64)})`,footer:{text:"Staff • Регистрация"}}],components:[new ActionRowBuilder().addComponents(approve)]}).catch(()=>{});
        }
        return editInteraction(interaction, {content:"Регистрация отправлена Staff на подтверждение."});
      }
      if (interaction.customId.startsWith("report:")) {
        if (!interaction.inGuild() || !interaction.channel?.isThread() || !(await isModerator(interaction))) return sendReply(interaction, {content:"Отчёт доступен только в ветке модератору.",flags:MessageFlags.Ephemeral});
        if (!db.prepare("SELECT 1 FROM users WHERE discord_id=? AND status='approved'").get(interaction.user.id)) return sendReply(interaction, {content:"Регистрация не подтверждена.",flags:MessageFlags.Ephemeral});
        const [, type, draftId] = interaction.customId.split(":");
        const data = {type, topic:interaction.fields.getTextInputValue("topic"), problem:type === "custom" ? interaction.fields.getTextInputValue("problem") : "", details:interaction.fields.getTextInputValue("details"), steam64:interaction.fields.getTextInputValue("steam64") || "", url:`https://discord.com/channels/${interaction.guildId}/${interaction.channelId}`};
        if (data.steam64 && !/^\d{17}$/.test(data.steam64)) return sendReply(interaction, {content:"SteamID64 игрока должен содержать 17 цифр.",flags:MessageFlags.Ephemeral});
        let id;
        if (draftId) {
          id = Number(draftId);
          const updated = db.prepare("UPDATE reports SET topic=?,problem=?,details=?,steam64=? WHERE id=? AND discord_id=? AND thread_id=? AND period_start=? AND status='draft'").run(data.topic,data.problem,data.details,data.steam64,id,interaction.user.id,interaction.channelId,currentPeriod());
          if (!updated.changes) return sendReply(interaction, {content:"Отчёт недоступен.",flags:MessageFlags.Ephemeral});
        } else {
          const result = db.prepare("INSERT INTO reports(discord_id,period_start,thread_id,thread_url,report_type,topic,problem,details,steam64,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(interaction.user.id,periodStart(),interaction.channelId,data.url,data.type,data.topic,data.problem,data.details,data.steam64,"draft",now());
          id = result.lastInsertRowid;
        }
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`send:${id}`).setLabel("Отправить").setStyle(ButtonStyle.Success),new ButtonBuilder().setCustomId(`edit:${id}`).setLabel("Редактировать").setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId(`cancel:${id}`).setLabel("Отменить").setStyle(ButtonStyle.Danger));
        return sendReply(interaction, {content:"Предпросмотр виден только вам.",embeds:[reportPreview(data)],components:[row],flags:MessageFlags.Ephemeral});
      }
    }
  } catch (error) {
    if (!isExpiredInteractionError(error)) console.error(error);
    await replyIfPossible(interaction, {content:"Произошла ошибка. Попробуйте ещё раз или обратитесь к Staff.",flags:MessageFlags.Ephemeral});
  }
});

async function manage(interaction, payload = null, confirmed = false) {
  const action = payload?.action ?? interaction.options.getString("action");
  const target = payload?.target ?? interaction.options.getString("target");
  const value = payload ? payload.value : interaction.options.getString("value");
  const reason = payload ? payload.reason : interaction.options.getString("reason")?.trim();
  if (action !== "stats" && action !== "report" && !confirmed) {
    if (!reason) return sendReply(interaction, {content:"Укажите причину изменения.",flags:MessageFlags.Ephemeral});
    const pending = db.prepare("INSERT INTO pending_actions(actor_id,payload,created_at) VALUES(?,?,?)").run(interaction.user.id,JSON.stringify({action,target,value,reason}),now());
    const button = new ButtonBuilder().setCustomId(`confirm_manage:${pending.lastInsertRowid}`).setLabel("Подтвердить").setStyle(ButtonStyle.Danger);
    return sendReply(interaction, {content:`Подтвердите действие ${action} для ${target}. Значение: ${value ?? "—"}. Причина: ${reason}`,components:[new ActionRowBuilder().addComponents(button)],flags:MessageFlags.Ephemeral});
  }
  const period = currentPeriod();
  if (action === "set_salary") {
    if (interaction.user.id !== ownerId) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const [key, setting] of Object.entries(value)) {
        setSetting(key, setting);
        db.prepare("DELETE FROM settings WHERE key=?").run(`next_${key}`);
      }
      log(interaction.user.id,"salary_settings_changed",target,JSON.stringify(value));
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
    return sendReply(interaction, {content:"Ставки сохранены и действуют для текущей недели.",flags:MessageFlags.Ephemeral});
  }
  if (action === "set_config") {
    if (interaction.user.id !== ownerId) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
    if (target === "guild_id" && !client.guilds.cache.has(value)) return sendReply(interaction, {content:"Бот не находится на выбранном сервере.",flags:MessageFlags.Ephemeral});
    if (target === "moderator_role_id") {
      const guild = client.guilds.cache.get(getSetting("guild_id",env.GUILD_ID));
      if (!guild || !(await guild.roles.fetch(value).catch(()=>null))) return sendReply(interaction, {content:"Роль не найдена на текущем сервере. Откройте настройки и выберите её снова.",flags:MessageFlags.Ephemeral});
    }
    const key = target;
    const previous = getSetting(key);
    setSetting(key,value);
    db.prepare("DELETE FROM settings WHERE key=?").run(`next_${key}`);
    log(interaction.user.id,"setting_changed",target,JSON.stringify({previous,value}));
    return sendReply(interaction, {content:"Настройка сохранена и действует для текущей недели.",flags:MessageFlags.Ephemeral});
  }
  if (action === "staff_access") {
    if (interaction.user.id !== ownerId) return sendReply(interaction, {content:"Недостаточно прав.",flags:MessageFlags.Ephemeral});
    if (value) db.prepare("INSERT OR IGNORE INTO staff(discord_id) VALUES(?)").run(target);
    else db.prepare("DELETE FROM staff WHERE discord_id=?").run(target);
    log(interaction.user.id,value ? "staff_granted" : "staff_revoked",target,null);
    return sendReply(interaction, {content:`Доступ Staff ${value ? "выдан" : "снят"} для <@${target}>.`,flags:MessageFlags.Ephemeral});
  }
  if (action === "report") {
    const report = db.prepare("SELECT * FROM reports WHERE id=?").get(Number(target));
    if (!report) return sendReply(interaction, {content:"Отчёт не найден.",flags:MessageFlags.Ephemeral});
    return sendReply(interaction, {content:`Отчёт №${report.id}\nАвтор: <@${report.discord_id}>\nСтатус: ${report.status}\nТип: ${report.report_type}\nТема: ${report.topic}\nЧто произошло: ${report.problem || "—"}\nДействия: ${report.details}\nSteamID64: ${report.steam64 || "—"}\nВетка: ${report.thread_url}`,flags:MessageFlags.Ephemeral});
  }
  if (action === "cancel") {
    if (!reason) return sendReply(interaction, {content:"Укажите причину отмены.",flags:MessageFlags.Ephemeral});
    const report = db.prepare("SELECT * FROM reports WHERE id=? AND status='sent' AND period_start=?").get(Number(target),period);
    if (!report) return sendReply(interaction, {content:"Засчитанный отчёт текущего периода не найден.",flags:MessageFlags.Ephemeral});
    db.prepare("UPDATE reports SET status='cancelled',cancelled_at=?,cancel_reason=? WHERE id=?").run(now(),reason,report.id);
    log(interaction.user.id,"report_cancelled",String(report.id),reason);
    const user = await client.users.fetch(report.discord_id).catch(()=>null);
    await user?.send(formatMessage(`Ваш отчёт №${report.id} отменён. Причина: ${reason}`)).catch(()=>{});
    return sendReply(interaction, {content:`Отчёт №${report.id} отменён.`,flags:MessageFlags.Ephemeral});
  }
  const user = db.prepare("SELECT * FROM users WHERE discord_id=? OR steam64=?").get(target, target);
  if (!user) return sendReply(interaction, {content:"Сотрудник не найден.",flags:MessageFlags.Ephemeral});
  if (action === "stats") {
    const tickets = ticketCount(target,period);
    const warnings = db.prepare("SELECT count FROM warnings WHERE discord_id=? AND period_start=?").get(target,period)?.count ?? 0;
    return sendReply(interaction, {content:`<@${target}>\nСтатус: ${user.status}\nSteamID64: ${user.steam64}\nТикеты: ${tickets}\nПредупреждения: ${warnings}\nЗарплата: ${salary(tickets,warnings,salaryConfig()).total} 🪙`,flags:MessageFlags.Ephemeral});
  }
  if (!reason) return sendReply(interaction, {content:"Укажите причину изменения.",flags:MessageFlags.Ephemeral});
  let previous = null;
  if (action === "tickets") {
    previous = ticketCount(target,period);
    const amount = Number(value);
    if (!Number.isSafeInteger(amount) || amount <= 0 || !value) return sendReply(interaction, {content:"Укажите положительное количество тикетов.",flags:MessageFlags.Ephemeral});
    db.prepare("INSERT INTO adjustments(discord_id,period_start,amount,reason,actor_id,created_at) VALUES(?,?,?,?,?,?)").run(target,period,amount,reason,interaction.user.id,now());
  } else if (action === "warnings") {
    previous = db.prepare("SELECT count FROM warnings WHERE discord_id=? AND period_start=?").get(target,period)?.count ?? 0;
    const count = Number(value);
    if (!Number.isInteger(count) || count < 0 || count > 4 || value === null) return sendReply(interaction, {content:"Укажите число предупреждений от 0 до 4.",flags:MessageFlags.Ephemeral});
    db.prepare("INSERT INTO warnings(discord_id,period_start,count) VALUES(?,?,?) ON CONFLICT(discord_id,period_start) DO UPDATE SET count=excluded.count").run(target,period,count);
  } else if (action === "inactive" || action === "active") {
    previous = user.status;
    db.prepare("UPDATE users SET status=?,updated_at=? WHERE discord_id=?").run(action === "active" ? "approved" : "inactive",now(),target);
  } else if (action === "steam") {
    previous = user.steam64;
    if (!/^\d{17}$/.test(value ?? "")) return sendReply(interaction, {content:"SteamID64 должен содержать 17 цифр.",flags:MessageFlags.Ephemeral});
    if (db.prepare("SELECT 1 FROM users WHERE steam64=? AND discord_id<>?").get(value,target)) return sendReply(interaction, {content:"SteamID64 уже используется.",flags:MessageFlags.Ephemeral});
    db.prepare("UPDATE users SET steam64=?,steam_url=?,updated_at=? WHERE discord_id=?").run(value,steamUrl(value),now(),target);
  } else return sendReply(interaction, {content:"Неизвестное действие.",flags:MessageFlags.Ephemeral});
  log(interaction.user.id,action,target,JSON.stringify({previous,value,reason}));
  return sendReply(interaction, {content:`Изменение для <@${target}> сохранено.`,flags:MessageFlags.Ephemeral});
}

async function sendReport(interaction, id) {
  if (periodDue()) return updateInteraction(interaction, {content:"Период завершился. Создайте отчёт в новом периоде.",embeds:[],components:[]});
  if (!interaction.inGuild() || !interaction.channel?.isThread() || !(await isModerator(interaction)) || interaction.guildId !== getSetting("guild_id",env.GUILD_ID)) return updateInteraction(interaction, {content:"Доступ к отправке отчёта недоступен.",embeds:[],components:[]});
  const report = db.prepare("SELECT * FROM reports WHERE id=? AND discord_id=? AND status='draft'").get(id,interaction.user.id);
  if (!report) return updateInteraction(interaction, {content:"Черновик недоступен.",embeds:[],components:[]});
  if (report.thread_id !== interaction.channelId) return updateInteraction(interaction, {content:"Отчёт относится к другой ветке.",embeds:[],components:[]});
  if (report.period_start !== periodStart()) return updateInteraction(interaction, {content:"Период отчёта завершён. Создайте новый отчёт.",embeds:[],components:[]});
  if (!db.prepare("SELECT 1 FROM users WHERE discord_id=? AND status='approved'").get(interaction.user.id)) return updateInteraction(interaction, {content:"Регистрация не активна.",embeds:[],components:[]});
  if (db.prepare("SELECT 1 FROM reports WHERE thread_id=? AND status='sent'").get(report.thread_id)) return updateInteraction(interaction, {content:"Для этой ветки уже существует засчитанный отчёт.",embeds:[],components:[]});
  try {
    db.prepare("UPDATE reports SET status='sent',sent_at=? WHERE id=? AND status='draft'").run(now(),id);
  } catch (error) {
    if (error.code?.startsWith("ERR_SQLITE")) return updateInteraction(interaction, {content:"Для этой ветки уже существует засчитанный отчёт.",embeds:[],components:[]});
    throw error;
  }
  log(interaction.user.id,"report_sent",String(id),report.thread_id);
  await interaction.deferUpdate();
  const count = ticketCount(report.discord_id,report.period_start);
  const channel = await client.channels.fetch(report.thread_id).catch(()=>null);
  let closeError = null;
  try { if (!channel?.isThread()) throw new Error("thread_not_found"); await channel.setLocked(true,"Ticket closed by report"); await channel.setArchived(true,"Ticket closed by report"); } catch (e) { closeError = e; }
  const resultEmbed = reportResult(report, count, Boolean(closeError));
  await editInteraction(interaction, {content:null,embeds:[resultEmbed],components:[]});
  await interaction.user.send({embeds:[resultEmbed]}).catch(()=>{});
  if (!closeError && count === salaryConfig().norm) await interaction.user.send(formatMessage(`Вы выполнили недельную норму — ${salaryConfig().norm} тикетов. Можно продолжать работу.`)).catch(()=>{});
  if (closeError) {
    const recipients = new Set([ownerId, ...db.prepare("SELECT discord_id FROM staff").all().map(row => row.discord_id)]);
    for (const staffId of recipients) {
      const staff = await client.users.fetch(staffId).catch(()=>null);
      await staff?.send(formatMessage(`Не удалось закрыть/заблокировать ветку ${report.thread_url}. Тикет №${id} засчитан модератору <@${report.discord_id}>.`)).catch(()=>{});
    }
  }
}

try {
  const token = await loadToken();
  await client.login(token);
  rememberToken(token);
} catch (error) {
  console.error(`Не удалось запустить бота: ${error.message}`);
  process.exitCode = 1;
}

