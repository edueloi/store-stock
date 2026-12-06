import { Audio, interpolate, staticFile, useCurrentFrame } from "remotion";

const scenes = [
  { at: 0, title: "Pedido e troca", sub: "Do registro à devolução ao estoque", tag: "TUTORIAL BOXSYS" },
  { at: 150, title: "1. Crie o pedido", sub: "Abra o PDV, escolha os produtos e informe as quantidades.", tag: "VENDA" },
  { at: 720, title: "2. Registre o pagamento", sub: "Escolha a forma de pagamento e finalize o pedido.", tag: "PAGAMENTO" },
  { at: 1050, title: "3. Localize o pedido", sub: "Em Pedidos, abra a venda e escolha Devolver / trocar.", tag: "PEDIDOS" },
  { at: 1380, title: "4. Marque a devolução", sub: "Selecione o item e a quantidade que o cliente trouxe.", tag: "DEVOLUÇÃO" },
  { at: 1680, title: "5. Defina o destino", sub: "Volta ao estoque para revenda. Defeito: descarte.", tag: "ESTOQUE" },
  { at: 1980, title: "6. Inclua o produto novo", sub: "A diferença é calculada automaticamente.", tag: "TROCA" },
  { at: 2250, title: "7. Ajuste o pagamento", sub: "Receba a diferença ou escolha como devolver o saldo.", tag: "PAGAMENTO" },
  { at: 2520, title: "Pronto!", sub: "Confirme para registrar a troca e atualizar o estoque.", tag: "CONCLUÍDO" },
];

export const OrderExchangeTutorial: React.FC = () => {
  const frame = useCurrentFrame();
  const index = scenes.reduce((found, scene, i) => (frame >= scene.at ? i : found), 0);
  const scene = scenes[index];
  const inFrame = frame - scene.at;
  const opacity = interpolate(inFrame, [0, 18], [0, 1], { extrapolateRight: "clamp" });
  const panel = index >= 4 && index <= 7;
  return (
    <div style={{ width: 1280, height: 720, background: "#0b1220", color: "#e2e8f0", fontFamily: "Arial, sans-serif", overflow: "hidden", position: "relative" }}>
      <Audio src={staticFile("voiceover/pedido-troca.mp3")} />
      <div style={{ position: "absolute", inset: 0, opacity: 0.24, backgroundImage: "radial-gradient(#315078 1px, transparent 1px)", backgroundSize: "26px 26px" }} />
      <div style={{ position: "absolute", left: 64, top: 56, color: "#38bdf8", fontWeight: 800, fontSize: 16, letterSpacing: 3 }}>BOXSYS <span style={{ color: "#64748b", fontWeight: 500 }}>• GUIA RÁPIDO</span></div>
      <div style={{ position: "absolute", left: 64, top: 140, width: 510, opacity, transform: `translateY(${interpolate(inFrame, [0, 18], [22, 0], { extrapolateRight: "clamp" })}px)` }}>
        <div style={{ color: "#fbbf24", fontSize: 14, fontWeight: 800, letterSpacing: 2, marginBottom: 18 }}>{scene.tag}</div>
        <div style={{ color: "white", fontSize: 46, fontWeight: 800, lineHeight: 1.1, marginBottom: 22 }}>{scene.title}</div>
        <div style={{ color: "#cbd5e1", fontSize: 23, lineHeight: 1.45 }}>{scene.sub}</div>
        {index === 0 && <div style={{ marginTop: 34, color: "#94a3b8", fontSize: 16 }}>Veja como registrar uma venda e trocar um produto com controle de estoque.</div>}
        {index === 8 && <div style={{ marginTop: 26, color: "#86efac", fontSize: 17, fontWeight: 700 }}>Cartão: o estorno na maquininha é feito fora do sistema.</div>}
      </div>
      <div style={{ position: "absolute", left: 625, top: 112, width: 590, height: 500, borderRadius: 22, background: "#f8fafc", color: "#0f172a", boxShadow: "0 30px 90px #0008", opacity, overflow: "hidden" }}>
        <div style={{ height: 38, background: "#e2e8f0", display: "flex", alignItems: "center", padding: "0 16px", gap: 7 }}><i style={{ width: 9, height: 9, borderRadius: 9, background: "#fb7185" }} /><i style={{ width: 9, height: 9, borderRadius: 9, background: "#fbbf24" }} /><i style={{ width: 9, height: 9, borderRadius: 9, background: "#34d399" }} /><span style={{ marginLeft: 12, fontSize: 12, color: "#64748b" }}>Store BoxSys · {panel ? "Pedidos / Devolver e trocar" : "PDV / Nova venda"}</span></div>
        <div style={{ display: "flex", height: 462 }}>
          <div style={{ width: 122, background: "#111c31", color: "#cbd5e1", padding: "22px 14px", fontSize: 13, lineHeight: "38px" }}><b style={{ color: "white" }}>BOXSYS</b><br />Início<br />PDV<br /><span style={{ color: "#fbbf24" }}>Pedidos</span><br />Produtos<br />Estoque</div>
          <div style={{ flex: 1, padding: 22, position: "relative" }}>
            <div style={{ fontWeight: 800, fontSize: 19, marginBottom: 16 }}>{panel ? "Devolver / trocar pedido #00428" : "Nova venda"}</div>
            {index < 3 ? <>
              <div style={row}>Buscar produto <span>⌕</span></div><div style={row}>Óculos Solar Urban <span>−　1　+</span></div><div style={row}>Armação Classic <span>−　1　+</span></div>
              <div style={{ ...row, background: "#eff6ff", borderColor: "#bfdbfe", fontWeight: 700 }}>Cliente　 Ana Souza <span>Selecionado ✓</span></div>
              <div style={{ marginTop: 16, padding: 14, borderRadius: 12, background: "#f1f5f9", fontSize: 14 }}>Total do pedido <b style={{ float: "right" }}>R$ 280,00</b><br /><small style={{ color: "#64748b" }}>Pagamento: PIX</small></div>
              <div style={button}>Finalizar pedido　✓</div>
            </> : <>
              <div style={{ ...row, borderColor: index === 4 ? "#fbbf24" : "#e2e8f0", background: index === 4 ? "#fffbeb" : "white" }}>1 un. Óculos Solar Urban <span>Devolver</span></div>
              <div style={{ ...row, background: "#ecfdf5", borderColor: "#86efac" }}>Quantidade devolvida: 1 <span>R$ 180,00</span></div>
              <div style={{ display: "flex", gap: 10, marginTop: 10 }}><div style={{ ...button, flex: 1, marginTop: 0, background: index === 5 ? "#059669" : "#e2e8f0", color: index === 5 ? "white" : "#334155" }}>✓ Volta ao estoque</div><div style={{ ...button, flex: 1, marginTop: 0, background: "#f1f5f9", color: "#64748b" }}>Descarte</div></div>
              {index >= 6 && <><div style={{ ...row, marginTop: 14 }}>Trocar por: Armação Classic <span>R$ 220,00</span></div><div style={{ ...row, background: "#fffbeb", borderColor: "#fde68a", fontWeight: 700 }}>Cliente paga a diferença <span>R$ 40,00</span></div></>}
              {index >= 7 && <><div style={{ color: "#64748b", fontSize: 12, marginTop: 12, marginBottom: 5 }}>Forma para receber a diferença</div><div style={{ display: "flex", gap: 8 }}>{["Dinheiro", "PIX", "Débito", "Crédito", "Crediário"].map((m, i) => <span key={m} style={{ padding: "8px 10px", borderRadius: 9, background: i === 1 ? "#dbeafe" : "#f1f5f9", color: i === 1 ? "#1d4ed8" : "#475569", fontSize: 12, fontWeight: 700 }}>{m}</span>)}</div></>}
              <div style={{ ...button, background: "#2563eb" }}>{index >= 8 ? "Troca registrada　✓" : "Confirmar devolução / troca"}</div>
            </>}
          </div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 64, right: 64, bottom: 42, height: 4, background: "#263449", borderRadius: 5 }}><div style={{ width: `${(frame / 2852) * 100}%`, height: 4, background: "#38bdf8", borderRadius: 5 }} /></div>
      <div style={{ position: "absolute", right: 66, top: 65, color: "#64748b", fontSize: 13 }}>{String(index + 1).padStart(2, "0")} / 09</div>
    </div>
  );
};

const row: React.CSSProperties = { background: "white", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 13px", marginBottom: 9, fontSize: 13, color: "#334155" };
const button: React.CSSProperties = { background: "#2563eb", color: "white", padding: "12px 15px", borderRadius: 10, textAlign: "center", fontSize: 13, fontWeight: 800, marginTop: 14 };
