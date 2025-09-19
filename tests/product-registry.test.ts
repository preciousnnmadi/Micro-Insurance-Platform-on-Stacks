import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_POLICY_TYPE = 101;
const ERR_INVALID_PREMIUM = 102;
const ERR_INVALID_COVERAGE = 103;
const ERR_INVALID_CONDITIONS = 104;
const ERR_POLICY_ALREADY_EXISTS = 105;
const ERR_POLICY_NOT_FOUND = 106;
const ERR_AUTHORITY_NOT_VERIFIED = 108;
const ERR_INVALID_MAX_POLICIES = 109;
const ERR_INVALID_CURRENCY = 110;
const ERR_INVALID_DURATION = 111;
const ERR_INVALID_UPDATE_PARAM = 112;
const ERR_MAX_POLICIES_EXCEEDED = 113;
const ERR_INVALID_RISK_LEVEL = 114;

interface Policy {
  policyType: string;
  premium: number;
  coverage: number;
  conditions: string;
  timestamp: number;
  creator: string;
  currency: string;
  duration: number;
  riskLevel: number;
  status: boolean;
}

interface PolicyUpdate {
  updateType: string;
  updatePremium: number;
  updateCoverage: number;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class PolicyRegistryMock {
  state: {
    nextPolicyId: number;
    maxPolicies: number;
    creationFee: number;
    authorityContract: string | null;
    policies: Map<number, Policy>;
    policyUpdates: Map<number, PolicyUpdate>;
    policiesByType: Map<string, number>;
  } = {
    nextPolicyId: 0,
    maxPolicies: 1000,
    creationFee: 1000,
    authorityContract: null,
    policies: new Map(),
    policyUpdates: new Map(),
    policiesByType: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextPolicyId: 0,
      maxPolicies: 1000,
      creationFee: 1000,
      authorityContract: null,
      policies: new Map(),
      policyUpdates: new Map(),
      policiesByType: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
  }

  isVerifiedAuthority(principal: string): Result<boolean> {
    return { ok: true, value: this.authorities.has(principal) };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setCreationFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.creationFee = newFee;
    return { ok: true, value: true };
  }

  createPolicy(
    policyType: string,
    premium: number,
    coverage: number,
    conditions: string,
    currency: string,
    duration: number,
    riskLevel: number
  ): Result<number> {
    if (this.state.nextPolicyId >= this.state.maxPolicies) return { ok: false, value: ERR_MAX_POLICIES_EXCEEDED };
    if (!policyType || policyType.length > 50) return { ok: false, value: ERR_INVALID_POLICY_TYPE };
    if (premium <= 0) return { ok: false, value: ERR_INVALID_PREMIUM };
    if (coverage <= 0) return { ok: false, value: ERR_INVALID_COVERAGE };
    if (!conditions || conditions.length > 200) return { ok: false, value: ERR_INVALID_CONDITIONS };
    if (!["STX", "USD"].includes(currency)) return { ok: false, value: ERR_INVALID_CURRENCY };
    if (duration <= 0) return { ok: false, value: ERR_INVALID_DURATION };
    if (riskLevel > 100) return { ok: false, value: ERR_INVALID_RISK_LEVEL };
    if (!this.isVerifiedAuthority(this.caller).value) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.policiesByType.has(policyType)) return { ok: false, value: ERR_POLICY_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.creationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextPolicyId;
    const policy: Policy = {
      policyType,
      premium,
      coverage,
      conditions,
      timestamp: this.blockHeight,
      creator: this.caller,
      currency,
      duration,
      riskLevel,
      status: true,
    };
    this.state.policies.set(id, policy);
    this.state.policiesByType.set(policyType, id);
    this.state.nextPolicyId++;
    return { ok: true, value: id };
  }

  getPolicy(id: number): Policy | null {
    return this.state.policies.get(id) || null;
  }

  updatePolicy(id: number, updateType: string, updatePremium: number, updateCoverage: number): Result<boolean> {
    const policy = this.state.policies.get(id);
    if (!policy) return { ok: false, value: false };
    if (policy.creator !== this.caller) return { ok: false, value: false };
    if (!updateType || updateType.length > 50) return { ok: false, value: false };
    if (updatePremium <= 0) return { ok: false, value: false };
    if (updateCoverage <= 0) return { ok: false, value: false };
    if (this.state.policiesByType.has(updateType) && this.state.policiesByType.get(updateType) !== id) {
      return { ok: false, value: false };
    }

    const updated: Policy = {
      ...policy,
      policyType: updateType,
      premium: updatePremium,
      coverage: updateCoverage,
      timestamp: this.blockHeight,
    };
    this.state.policies.set(id, updated);
    this.state.policiesByType.delete(policy.policyType);
    this.state.policiesByType.set(updateType, id);
    this.state.policyUpdates.set(id, {
      updateType,
      updatePremium,
      updateCoverage,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getPolicyCount(): Result<number> {
    return { ok: true, value: this.state.nextPolicyId };
  }

  checkPolicyExistence(policyType: string): Result<boolean> {
    return { ok: true, value: this.state.policiesByType.has(policyType) };
  }
}

describe("PolicyRegistry", () => {
  let contract: PolicyRegistryMock;

  beforeEach(() => {
    contract = new PolicyRegistryMock();
    contract.reset();
  });

  it("creates a policy successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const policy = contract.getPolicy(0);
    expect(policy?.policyType).toBe("CropFailure");
    expect(policy?.premium).toBe(100);
    expect(policy?.coverage).toBe(1000);
    expect(policy?.conditions).toBe("Drought");
    expect(policy?.currency).toBe("STX");
    expect(policy?.duration).toBe(30);
    expect(policy?.riskLevel).toBe(50);
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate policy types", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    const result = contract.createPolicy("CropFailure", 200, 2000, "Flood", "USD", 60, 60);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_POLICY_ALREADY_EXISTS);
  });

  it("rejects non-authorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2FAKE";
    contract.authorities = new Set();
    const result = contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects policy creation without authority contract", () => {
    const result = contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid policy type", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("", 100, 1000, "Drought", "STX", 30, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_POLICY_TYPE);
  });

  it("rejects invalid premium", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("CropFailure", 0, 1000, "Drought", "STX", 30, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PREMIUM);
  });

  it("rejects invalid coverage", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("CropFailure", 100, 0, "Drought", "STX", 30, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_COVERAGE);
  });

  it("rejects invalid conditions", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("CropFailure", 100, 1000, "", "STX", 30, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CONDITIONS);
  });

  it("rejects invalid currency", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("CropFailure", 100, 1000, "Drought", "BTC", 30, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CURRENCY);
  });

  it("rejects invalid duration", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 0, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DURATION);
  });

  it("rejects invalid risk level", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 101);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_RISK_LEVEL);
  });

  it("updates a policy successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    const result = contract.updatePolicy(0, "FloodInsurance", 200, 2000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const policy = contract.getPolicy(0);
    expect(policy?.policyType).toBe("FloodInsurance");
    expect(policy?.premium).toBe(200);
    expect(policy?.coverage).toBe(2000);
    const update = contract.state.policyUpdates.get(0);
    expect(update?.updateType).toBe("FloodInsurance");
    expect(update?.updatePremium).toBe(200);
    expect(update?.updateCoverage).toBe(2000);
  });

  it("rejects update for non-existent policy", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updatePolicy(99, "FloodInsurance", 200, 2000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects update by non-creator", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    contract.caller = "ST3FAKE";
    const result = contract.updatePolicy(0, "FloodInsurance", 200, 2000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets creation fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setCreationFee(2000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.creationFee).toBe(2000);
    contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    expect(contract.stxTransfers).toEqual([{ amount: 2000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("returns correct policy count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    contract.createPolicy("FloodInsurance", 200, 2000, "Flood", "USD", 60, 60);
    const result = contract.getPolicyCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks policy existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createPolicy("CropFailure", 100, 1000, "Drought", "STX", 30, 50);
    const result = contract.checkPolicyExistence("CropFailure");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkPolicyExistence("NonExistent");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses policy parameters with Clarity types", () => {
    const policyType = stringUtf8CV("CropFailure");
    const premium = uintCV(100);
    const coverage = uintCV(1000);
    expect(policyType.value).toBe("CropFailure");
    expect(premium.value).toEqual(BigInt(100));
    expect(coverage.value).toEqual(BigInt(1000));
  });
});