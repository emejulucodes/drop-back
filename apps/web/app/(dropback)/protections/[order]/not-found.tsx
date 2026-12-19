import Link from "next/link";
import { Message } from "../../message.tsx";

export default function ProtectionNotFound() {
  return (
    <Message title="We cannot find this protection.">
      <p>
        It may belong to another device, or this purchase may not be protected
        yet. A protection opens only on the device that made it.
      </p>
      <p>
        <Link href="/protections">See my protections</Link>
      </p>
    </Message>
  );
}
