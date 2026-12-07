import { 
	MessageFlags
} from "discord.js";


export async function safeShowModal(interaction, modal) {
  try {
    return await interaction.showModal(modal);
  } catch (error) {
    console.error(`Не удалось открыть форму для взаимодействия ${interaction.id}`, error);
    await replyIfPossible(interaction, {
      content: isExpiredInteractionError(error)
        ? "Кнопка устарела. Нажмите её ещё раз."
        : "Не удалось открыть форму. Попробуйте ещё раз.",
      flags: MessageFlags.Ephemeral
    }).catch(logError => console.error("Не удалось сообщить об ошибке формы", logError));
  }
}



export async function replyIfPossible(interaction, payload) {
  if (interaction.replied || interaction.deferred) return;
  try {
    await sendReply(interaction, payload);
  } catch (error) {
    if (!isExpiredInteractionError(error)) throw error;
    console.warn(`Взаимодействие ${interaction.id} уже недоступно (${error.code}).`);
  }
}