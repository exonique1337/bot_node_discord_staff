import { 
  SlashCommandBuilder, 
  InteractionContextType 
} from "discord.js"

export const commands = [
  new SlashCommandBuilder().setName("help").setDescription("Справка по командам бота").setContexts(InteractionContextType.BotDM),
  new SlashCommandBuilder().setName("overview").setDescription("Текущий итог по модераторам").setContexts(InteractionContextType.BotDM),
  new SlashCommandBuilder().setName("audit").setDescription("Журнал действий за последние 90 дней").setContexts(InteractionContextType.BotDM),
  new SlashCommandBuilder().setName("export").setDescription("Получить CSV с итогами недели").setContexts(InteractionContextType.BotDM).addStringOption(o => o.setName("period").setDescription("Начало периода в ISO, для последней недели оставьте пустым")),
  new SlashCommandBuilder().setName("export_staff").setDescription("CSV по модераторам и закрытым тикетам").setContexts(InteractionContextType.BotDM).addStringOption(o => o.setName("period").setDescription("Начало периода в ISO, по умолчанию текущий")),
  new SlashCommandBuilder().setName("export_reports").setDescription("Получить CSV со всеми тикетами").setContexts(InteractionContextType.BotDM).addStringOption(o => o.setName("period").setDescription("Начало периода в ISO, для текущего периода оставьте пустым")).addStringOption(o => o.setName("user_id").setDescription("Discord ID сотрудника, необязательно")),
  new SlashCommandBuilder().setName("close_ticket").setDescription("Заполнить отчёт и закрыть текущую ветку").setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder().setName("menu").setDescription("Открыть личное меню бота").setContexts(InteractionContextType.BotDM),
  new SlashCommandBuilder().setContexts(InteractionContextType.BotDM).setName("approve").setDescription("Подтвердить регистрацию модератора").addStringOption(o => o.setName("user_id").setDescription("Discord ID модератора").setRequired(true)),
  new SlashCommandBuilder().setContexts(InteractionContextType.BotDM).setName("settings").setDescription("Настройки бота для владельца").addStringOption(o => o.setName("option").setDescription("Изменить настройку или посмотреть").setRequired(true).addChoices({name:"Показать",value:"show"},{name:"Роль модератора",value:"moderator_role_id"},{name:"Сервер",value:"guild_id"},{name:"Время закрытия, час МСК",value:"close_hour"},{name:"Оклад",value:"salary_base"},{name:"Норма тикетов",value:"salary_norm"},{name:"Премия за норму",value:"salary_norm_bonus"},{name:"За тикет сверх нормы",value:"salary_extra_rate"},{name:"Штраф за предупреждение",value:"salary_warning_penalty"},{name:"Минимум зарплаты",value:"salary_minimum"},{name:"Выплата при нуле тикетов",value:"salary_zero_tickets"})).addStringOption(o => o.setName("value").setDescription("Новое значение")),
  new SlashCommandBuilder().setContexts(InteractionContextType.BotDM).setName("manage").setDescription("Управление модератором для Staff").addStringOption(o => o.setName("action").setDescription("Действие").setRequired(true).addChoices({name:"Статистика",value:"stats"},{name:"Добавить тикеты",value:"tickets"},{name:"Предупреждения",value:"warnings"},{name:"Инактив",value:"inactive"},{name:"Вернуть",value:"active"},{name:"Изменить SteamID64",value:"steam"},{name:"Отменить отчёт",value:"cancel"},{name:"Открыть отчёт",value:"report"})).addStringOption(o => o.setName("target").setDescription("Discord ID сотрудника или ID отчёта").setRequired(true)).addStringOption(o => o.setName("value").setDescription("Значение")).addStringOption(o => o.setName("reason").setDescription("Причина")),
  new SlashCommandBuilder().setContexts(InteractionContextType.BotDM).setName("staff").setDescription("Назначить или снять Staff").addStringOption(o => o.setName("user_id").setDescription("Discord ID сотрудника").setRequired(true)).addBooleanOption(o => o.setName("access").setDescription("Выдать доступ").setRequired(true)),
  new SlashCommandBuilder().setContexts(InteractionContextType.BotDM).setName("broadcast").setDescription("Создать новость для рассылки модераторам")
  ,new SlashCommandBuilder().setContexts(InteractionContextType.BotDM).setName("health").setDescription("Показать состояние бота и расчёта")
  ,new SlashCommandBuilder().setContexts(InteractionContextType.BotDM).setName("preview_salary").setDescription("Предварительный расчёт зарплаты за текущую неделю")
].map(c => c.toJSON());



export const ownerId = "921387977261850625";
export const moderatorRoleId = env.MODERATOR_ROLE_ID;

