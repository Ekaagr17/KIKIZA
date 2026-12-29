/**
 * Pure Computer Networks simulation engines:
 * 1. TCP 3-Way Handshake & Data Transfer (with optional packet drop & retransmission)
 * 2. Sliding Window / Go-Back-N (configurable window size & dropped frame)
 * 3. IPv4 Subnetting & Router Hop Decision
 */

export type NetworkScenario = "tcp-handshake" | "go-back-n" | "subnetting";

export interface PacketStep {
  index: number;
  from: "client" | "router" | "server";
  to: "client" | "router" | "server";
  label: string;
  flags: string;
  dropped: boolean;
  retransmit: boolean;
  clientState: string;
  serverState: string;
  headline: string;
  explanation: string;
}

export function generateTcpTrace(dropDataPacket: boolean): PacketStep[] {
  const steps: PacketStep[] = [
    {
      index: 0,
      from: "client",
      to: "server",
      label: "SYN seq=100",
      flags: "SYN",
      dropped: false,
      retransmit: false,
      clientState: "SYN_SENT",
      serverState: "LISTEN",
      headline: "1. Client sends SYN (seq=100)",
      explanation:
        "Initiates connection and synchronizes initial sequence number.",
    },
    {
      index: 1,
      from: "server",
      to: "client",
      label: "SYN-ACK seq=300 ack=101",
      flags: "SYN+ACK",
      dropped: false,
      retransmit: false,
      clientState: "SYN_SENT",
      serverState: "SYN_RECEIVED",
      headline: "2. Server responds SYN-ACK",
      explanation:
        "Acknowledges client seq=100 (ack=101) and advertises seq=300.",
    },
    {
      index: 2,
      from: "client",
      to: "server",
      label: "ACK ack=301",
      flags: "ACK",
      dropped: false,
      retransmit: false,
      clientState: "ESTABLISHED",
      serverState: "ESTABLISHED",
      headline: "3. Client sends final ACK",
      explanation:
        "Three-way handshake complete; full-duplex channel is ESTABLISHED.",
    },
  ];

  if (dropDataPacket) {
    steps.push(
      {
        index: steps.length,
        from: "client",
        to: "router",
        label: "DATA len=50 seq=101 (DROPPED)",
        flags: "PSH+ACK",
        dropped: true,
        retransmit: false,
        clientState: "ESTABLISHED (awaiting ACK)",
        serverState: "ESTABLISHED",
        headline: "4. Router drops DATA segment seq=101",
        explanation:
          "Congestion or link fault drops the packet; server never sends ACK 151.",
      },
      {
        index: steps.length + 1,
        from: "client",
        to: "server",
        label: "RETX DATA len=50 seq=101",
        flags: "RETX PSH+ACK",
        dropped: false,
        retransmit: true,
        clientState: "RTO expired → Retransmit",
        serverState: "ESTABLISHED",
        headline: "5. Timeout expires — client retransmits seq=101",
        explanation:
          "TCP RTO timer fires and safely resends the unacknowledged segment.",
      },
    );
  } else {
    steps.push({
      index: steps.length,
      from: "client",
      to: "server",
      label: "DATA len=50 seq=101",
      flags: "PSH+ACK",
      dropped: false,
      retransmit: false,
      clientState: "ESTABLISHED",
      serverState: "ESTABLISHED",
      headline: "4. Client sends DATA segment seq=101",
      explanation: "Delivers 50 payload bytes over the established connection.",
    });
  }

  steps.push(
    {
      index: steps.length,
      from: "server",
      to: "client",
      label: "ACK ack=151",
      flags: "ACK",
      dropped: false,
      retransmit: false,
      clientState: "ESTABLISHED",
      serverState: "ESTABLISHED",
      headline: "Server acknowledges DATA (ack=151)",
      explanation:
        "Confirms receipt of bytes 101..150; next expected byte is 151.",
    },
    {
      index: steps.length + 1,
      from: "client",
      to: "server",
      label: "FIN seq=151",
      flags: "FIN+ACK",
      dropped: false,
      retransmit: false,
      clientState: "FIN_WAIT_1",
      serverState: "CLOSE_WAIT",
      headline: "Client closes connection (FIN)",
      explanation: "Graceful teardown begins; server finishes pending writes.",
    },
  );
  return steps;
}

export function generateGoBackNTrace(
  windowSize = 3,
  dropFrame: number | null = 1,
): PacketStep[] {
  const w = Math.max(2, Math.min(5, Math.floor(windowSize)));
  const totalFrames = 5;
  const steps: PacketStep[] = [];
  let droppedOnce = false;
  let base = 0;

  while (base < totalFrames) {
    const end = Math.min(totalFrames, base + w);
    let lostFrame: number | null = null;

    for (let f = base; f < end; f += 1) {
      const willDrop = !droppedOnce && dropFrame === f;
      if (willDrop) {
        droppedOnce = true;
        lostFrame = f;
      }
      steps.push({
        index: steps.length,
        from: "client",
        to: willDrop ? "router" : "server",
        label: willDrop ? `FRAME ${f} (LOST)` : `FRAME ${f}`,
        flags: willDrop ? "DROP" : `WIN [${base}..${end - 1}]`,
        dropped: willDrop,
        retransmit: droppedOnce && lostFrame === null && f >= base,
        clientState: `base=${base}, next=${f + 1}`,
        serverState: `expect=${lostFrame !== null ? lostFrame : f}`,
        headline: willDrop
          ? `Frame ${f} lost in transit`
          : `Send Frame ${f} (window [${base}..${end - 1}])`,
        explanation: willDrop
          ? `Receiver expects Frame ${f} and discards out-of-order frames until timeout.`
          : `Sender pipelines up to W=${w} frames before waiting for cumulative ACK.`,
      });
    }

    if (lostFrame !== null) {
      steps.push({
        index: steps.length,
        from: "server",
        to: "client",
        label: `TIMEOUT → Go-Back-N to ${lostFrame}`,
        flags: "RTO",
        dropped: false,
        retransmit: true,
        clientState: `reset next=${lostFrame}`,
        serverState: `expect=${lostFrame}`,
        headline: `Timeout! Rewind window to Frame ${lostFrame}`,
        explanation:
          "Go-Back-N discards buffered out-of-order frames and retransmits starting from the lost frame.",
      });
      base = lostFrame;
    } else {
      steps.push({
        index: steps.length,
        from: "server",
        to: "client",
        label: `CUMULATIVE ACK ${end}`,
        flags: "ACK",
        dropped: false,
        retransmit: false,
        clientState: `slide base → ${end}`,
        serverState: `expect=${end}`,
        headline: `Server sends cumulative ACK ${end}`,
        explanation: `All frames < ${end} received in order; window slides forward.`,
      });
      base = end;
    }
  }

  return steps;
}

export interface SubnetInfo {
  ok: boolean;
  error?: string;
  ip: string;
  prefix: number;
  mask: string;
  network: string;
  broadcast: string;
  firstHost: string;
  lastHost: string;
  usableHosts: number;
}

function intToIp(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(
    ".",
  );
}

export function calculateIpv4Subnet(cidr: string): SubnetInfo {
  const empty: SubnetInfo = {
    ok: false,
    error: "Use valid IPv4 CIDR notation like 192.168.10.42/24.",
    ip: "",
    prefix: 24,
    mask: "",
    network: "",
    broadcast: "",
    firstHost: "",
    lastHost: "",
    usableHosts: 0,
  };
  const parts = cidr.trim().split("/");
  if (parts.length !== 2) return empty;
  const octets = parts[0]!
    .split(".")
    .map((o) => (/^\d+$/.test(o) ? Number(o) : -1));
  const prefix = /^\d+$/.test(parts[1]!) ? Number(parts[1]!) : -1;
  if (
    octets.length !== 4 ||
    octets.some((o) => o < 0 || o > 255) ||
    prefix < 8 ||
    prefix > 30
  ) {
    return {
      ...empty,
      error: "IPv4 octets must be 0..255 and prefix /8../30.",
    };
  }
  const ipInt =
    ((octets[0]! << 24) |
      (octets[1]! << 16) |
      (octets[2]! << 8) |
      octets[3]!) >>>
    0;
  const maskInt = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const netInt = (ipInt & maskInt) >>> 0;
  const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
  const usableHosts = Math.max(0, 2 ** (32 - prefix) - 2);

  return {
    ok: true,
    ip: intToIp(ipInt),
    prefix,
    mask: intToIp(maskInt),
    network: intToIp(netInt),
    broadcast: intToIp(bcastInt),
    firstHost: intToIp((netInt + 1) >>> 0),
    lastHost: intToIp((bcastInt - 1) >>> 0),
    usableHosts,
  };
}
