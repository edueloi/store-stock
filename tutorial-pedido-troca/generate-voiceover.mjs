import { mkdir, writeFile } from "node:fs/promises";

const narration = `Neste vídeo, você vai ver como registrar um pedido no BoxSys e depois fazer a troca de um produto, devolvendo o item ao estoque.\n\nPara criar um pedido, abra o PDV. Busque ou bipe os produtos, ajuste as quantidades e selecione o cliente, se houver. Confira o total, escolha a forma de pagamento e finalize a venda.\n\nPara fazer a troca, acesse Pedidos, localize a venda e abra a opção Devolver ou trocar. Na primeira etapa, marque o produto que o cliente trouxe e informe quantas unidades serão devolvidas.\n\nEscolha o destino do item: Volta ao estoque quando estiver em condições de revenda. Se estiver com defeito, selecione Descarte. Essa escolha atualiza o estoque e registra a movimentação.\n\nSe o cliente for levar outro produto, ative a troca e busque o novo item. O sistema calcula a diferença entre o valor devolvido e o produto novo.\n\nSe houver valor a receber, escolha dinheiro, PIX, débito, crédito ou crediário. Você também pode dividir entre formas de pagamento. O crediário exige um cliente identificado.\n\nSe sobrar valor para o cliente, escolha devolver em dinheiro ou gerar crédito de troca no cadastro dele. Uma troca de mesmo valor não gera cobrança adicional.\n\nConfira o resumo e confirme. O sistema registra a devolução, ajusta o estoque e lança uma nova venda para o produto da troca. Se a venda original foi no cartão, faça o estorno diretamente na maquininha ou na adquirente. Pronto!`;

const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error("Defina ELEVENLABS_API_KEY para gerar a narração.");
const voiceId = "21m00Tcm4TlvDq8ikWAM";
const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
  method: "POST",
  headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
  body: JSON.stringify({
    text: narration,
    model_id: "eleven_multilingual_v2",
    voice_settings: { stability: 0.52, similarity_boost: 0.78, style: 0.18 },
  }),
});
if (!response.ok) throw new Error(`ElevenLabs respondeu ${response.status}: ${(await response.text()).slice(0, 300)}`);
const audio = Buffer.from(await response.arrayBuffer());
await mkdir("public/voiceover", { recursive: true });
await writeFile("public/voiceover/pedido-troca.mp3", audio);
console.log(`Narração gerada (${audio.length} bytes).`);
