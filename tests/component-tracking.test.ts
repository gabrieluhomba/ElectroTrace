import { describe, it, expect, beforeEach } from "vitest";

interface Component {
  manufacturer: string;
  serialNumber: string;
  specifications: string;
  originTimestamp: bigint;
  currentOwner: string;
  currentStage: bigint;
  lastUpdate: bigint;
  isActive: boolean;
}

interface History {
  stage: bigint;
  owner: string;
  timestamp: bigint;
  metadata: string;
}

const mockContract = {
  admin: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
  oracle: "SP000000000000000000002Q6VF78",
  paused: false,
  componentCounter: 0n,
  components: new Map<string, Component>(),
  componentHistory: new Map<string, History>(),
  STATUS_MANUFACTURED: 0n,
  STATUS_TESTED: 1n,
  STATUS_SHIPPED: 2n,
  STATUS_ASSEMBLED: 3n,
  STATUS_REJECTED: 4n,

  isAdmin(caller: string): boolean {
    return caller === this.admin;
  },

  isValidStage(stage: bigint): boolean {
    return (
      stage === this.STATUS_MANUFACTURED ||
      stage === this.STATUS_TESTED ||
      stage === this.STATUS_SHIPPED ||
      stage === this.STATUS_ASSEMBLED ||
      stage === this.STATUS_REJECTED
    );
  },

  transferAdmin(caller: string, newAdmin: string) {
    if (!this.isAdmin(caller)) return { error: 100 };
    if (newAdmin === "SP000000000000000000002Q6VF78") return { error: 104 };
    this.admin = newAdmin;
    return { value: true };
  },

  setOracle(caller: string, newOracle: string) {
    if (!this.isAdmin(caller)) return { error: 100 };
    if (newOracle === "SP000000000000000000002Q6VF78") return { error: 104 };
    this.oracle = newOracle;
    return { value: true };
  },

  setPaused(caller: string, pause: boolean) {
    if (!this.isAdmin(caller)) return { error: 100 };
    this.paused = pause;
    return { value: pause };
  },

  registerComponent(caller: string, serialNumber: string, specifications: string, owner: string) {
    if (this.paused) return { error: 103 };
    if (owner === "SP000000000000000000002Q6VF78") return { error: 104 };
    const componentId = this.componentCounter + 1n;
    const componentKey = `${componentId}`;
    if (this.components.has(componentKey)) return { error: 105 };
    this.components.set(componentKey, {
      manufacturer: caller,
      serialNumber,
      specifications,
      originTimestamp: 100n,
      currentOwner: owner,
      currentStage: this.STATUS_MANUFACTURED,
      lastUpdate: 100n,
      isActive: true,
    });
    this.componentHistory.set(`${componentId}-0`, {
      stage: this.STATUS_MANUFACTURED,
      owner,
      timestamp: 100n,
      metadata: "Component registered",
    });
    this.componentCounter = componentId;
    return { value: componentId };
  },

  updateComponentStatus(caller: string, componentId: bigint, newStage: bigint, metadata: string) {
    if (this.paused) return { error: 103 };
    if (!this.isValidStage(newStage)) return { error: 102 };
    const componentKey = `${componentId}`;
    const component = this.components.get(componentKey);
    if (!component) return { error: 101 };
    if (!component.isActive) return { error: 101 };
    if (caller !== component.currentOwner && caller !== this.oracle) return { error: 100 };
    const updateIndex = (this.componentHistory.get(`${componentId}-0`)?.stage ? 1n : 0n) + 1n;
    this.components.set(componentKey, {
      ...component,
      currentStage: newStage,
      lastUpdate: 101n,
      isActive: newStage !== this.STATUS_REJECTED,
    });
    this.componentHistory.set(`${componentId}-${updateIndex}`, {
      stage: newStage,
      owner: component.currentOwner,
      timestamp: 101n,
      metadata,
    });
    return { value: true };
  },

  transferComponent(caller: string, componentId: bigint, newOwner: string) {
    if (this.paused) return { error: 103 };
    if (newOwner === "SP000000000000000000002Q6VF78") return { error: 104 };
    const componentKey = `${componentId}`;
    const component = this.components.get(componentKey);
    if (!component) return { error: 101 };
    if (!component.isActive) return { error: 101 };
    if (caller !== component.currentOwner) return { error: 100 };
    const updateIndex = (this.componentHistory.get(`${componentId}-0`)?.stage ? 1n : 0n) + 1n;
    this.components.set(componentKey, { ...component, currentOwner: newOwner, lastUpdate: 101n });
    this.componentHistory.set(`${componentId}-${updateIndex}`, {
      stage: component.currentStage,
      owner: newOwner,
      timestamp: 101n,
      metadata: "Ownership transferred",
    });
    return { value: true };
  },

  deactivateComponent(caller: string, componentId: bigint) {
    if (!this.isAdmin(caller)) return { error: 100 };
    const componentKey = `${componentId}`;
    const component = this.components.get(componentKey);
    if (!component) return { error: 101 };
    if (!component.isActive) return { error: 101 };
    this.components.set(componentKey, { ...component, isActive: false, lastUpdate: 101n });
    return { value: true };
  },

  getComponent(componentId: bigint) {
    const component = this.components.get(`${componentId}`);
    if (!component) return { error: 101 };
    return { value: component };
  },

  getComponentHistory(componentId: bigint, index: bigint) {
    const history = this.componentHistory.get(`${componentId}-${index}`);
    if (!history) return { error: 101 };
    return { value: history };
  },
};

describe("Component Tracking Contract", () => {
  beforeEach(() => {
    mockContract.admin = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
    mockContract.oracle = "SP000000000000000000002Q6VF78";
    mockContract.paused = false;
    mockContract.componentCounter = 0n;
    mockContract.components = new Map();
    mockContract.componentHistory = new Map();
  });

  it("should register a component", () => {
    const result = mockContract.registerComponent(
      "ST2CY5...",
      "SN123456",
      "Microchip XYZ",
      "ST3NB..."
    );
    expect(result).toEqual({ value: 1n });
    expect(mockContract.components.get("1")).toEqual({
      manufacturer: "ST2CY5...",
      serialNumber: "SN123456",
      specifications: "Microchip XYZ",
      originTimestamp: 100n,
      currentOwner: "ST3NB...",
      currentStage: 0n,
      lastUpdate: 100n,
      isActive: true,
    });
    expect(mockContract.componentHistory.get("1-0")).toEqual({
      stage: 0n,
      owner: "ST3NB...",
      timestamp: 100n,
      metadata: "Component registered",
    });
  });

  it("should prevent component registration when paused", () => {
    mockContract.setPaused(mockContract.admin, true);
    const result = mockContract.registerComponent(
      "ST2CY5...",
      "SN123456",
      "Microchip XYZ",
      "ST3NB..."
    );
    expect(result).toEqual({ error: 103 });
  });

  it("should update component status by owner", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.updateComponentStatus(
      "ST3NB...",
      1n,
      1n,
      "Tested"
    );
    expect(result).toEqual({ value: true });
    expect(mockContract.components.get("1")?.currentStage).toBe(1n);
    expect(mockContract.componentHistory.get("1-1")).toEqual({
      stage: 1n,
      owner: "ST3NB...",
      timestamp: 101n,
      metadata: "Tested",
    });
  });

  it("should update component status by oracle", () => {
    mockContract.setOracle(mockContract.admin, "ST4RE...");
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.updateComponentStatus(
      "ST4RE...",
      1n,
      2n,
      "Shipped"
    );
    expect(result).toEqual({ value: true });
    expect(mockContract.components.get("1")?.currentStage).toBe(2n);
  });

  it("should prevent status update with invalid stage", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.updateComponentStatus(
      "ST3NB...",
      1n,
      999n,
      "Invalid"
    );
    expect(result).toEqual({ error: 102 });
  });

  it("should transfer component ownership", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.transferComponent("ST3NB...", 1n, "ST5PQ...");
    expect(result).toEqual({ value: true });
    expect(mockContract.components.get("1")?.currentOwner).toBe("ST5PQ...");
    expect(mockContract.componentHistory.get("1-1")).toEqual({
      stage: 0n,
      owner: "ST5PQ...",
      timestamp: 101n,
      metadata: "Ownership transferred",
    });
  });

  it("should prevent unauthorized ownership transfer", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.transferComponent("ST4RE...", 1n, "ST5PQ...");
    expect(result).toEqual({ error: 100 });
  });

  it("should deactivate component by admin", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.deactivateComponent(mockContract.admin, 1n);
    expect(result).toEqual({ value: true });
    expect(mockContract.components.get("1")?.isActive).toBe(false);
  });

  it("should prevent non-admin from deactivating component", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.deactivateComponent("ST4RE...", 1n);
    expect(result).toEqual({ error: 100 });
  });

  it("should get component details", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.getComponent(1n);
    expect(result.value).toEqual({
      manufacturer: "ST2CY5...",
      serialNumber: "SN123456",
      specifications: "Microchip XYZ",
      originTimestamp: 100n,
      currentOwner: "ST3NB...",
      currentStage: 0n,
      lastUpdate: 100n,
      isActive: true,
    });
  });

  it("should get component history", () => {
    mockContract.registerComponent("ST2CY5...", "SN123456", "Microchip XYZ", "ST3NB...");
    const result = mockContract.getComponentHistory(1n, 0n);
    expect(result.value).toEqual({
      stage: 0n,
      owner: "ST3NB...",
      timestamp: 100n,
      metadata: "Component registered",
    });
  });

  it("should prevent operations on invalid component", () => {
    const result = mockContract.getComponent(999n);
    expect(result).toEqual({ error: 101 });
  });
});