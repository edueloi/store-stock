import { Composition } from "remotion";
import { OrderExchangeTutorial } from "./Tutorial";

export const RemotionRoot: React.FC = () => (
  <Composition
    id="PedidoETroca"
    component={OrderExchangeTutorial}
    durationInFrames={2852}
    fps={30}
    width={1280}
    height={720}
    defaultProps={{}}
  />
);
