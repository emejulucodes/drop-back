import { utils } from "ethers";

/** The digest of AGENTS.md section 6, rebuilt from a proof's claim. */
export function digestOf({
  provider,
  parameters,
  context,
  owner,
  timestampS,
  epoch,
}) {
  const identifier = utils.keccak256(
    utils.toUtf8Bytes([provider, parameters, context].join("\n")),
  );
  const signData = [identifier, owner.toLowerCase(), timestampS, epoch].join(
    "\n",
  );
  return utils.hashMessage(signData);
}
