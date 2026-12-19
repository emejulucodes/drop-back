import { Message } from "../../message.tsx";

export default function LoadingProtection() {
  return (
    <Message title="Reading your protection…">
      <p role="status">It comes from the Stellar network, not from a copy.</p>
    </Message>
  );
}
