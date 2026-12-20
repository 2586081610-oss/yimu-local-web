import { round2 } from './format';

export type CalcOperator = '+' | '-' | '×' | '÷';

export interface CalcState {
  display: string;
  accumulator: number | null;
  pendingOp: CalcOperator | null;
  waitingNextOperand: boolean;
}

export const INITIAL_CALC_STATE: CalcState = {
  display: '0',
  accumulator: null,
  pendingOp: null,
  waitingNextOperand: false,
};

function applyBinaryOp(left: number, right: number, op: CalcOperator): number {
  switch (op) {
    case '+':
      return round2(left + right);
    case '-':
      return round2(left - right);
    case '×':
      return round2(left * right);
    case '÷':
      return right === 0 ? 0 : round2(left / right);
  }
}

export function calcInputDigit(state: CalcState, digit: string): CalcState {
  if (state.waitingNextOperand) {
    return {
      ...state,
      display: digit === '.' ? '0.' : digit,
      waitingNextOperand: false,
    };
  }
  if (digit === '.') {
    if (state.display.includes('.')) return state;
    return { ...state, display: `${state.display}.` };
  }
  if (state.display === '0') {
    return { ...state, display: digit };
  }
  const dotIdx = state.display.indexOf('.');
  if (dotIdx !== -1 && state.display.length - dotIdx > 2) {
    return state;
  }
  if (state.display.length >= 12) return state;
  return { ...state, display: state.display + digit };
}

export function calcBackspace(state: CalcState): CalcState {
  if (state.waitingNextOperand) {
    return { ...state, display: '0', waitingNextOperand: false };
  }
  if (state.display.length <= 1) {
    return { ...state, display: '0' };
  }
  return { ...state, display: state.display.slice(0, -1) };
}

/** 原版顺序求值（左到右，无乘除优先级） */
export function calcInputOperator(state: CalcState, op: CalcOperator): CalcState {
  const inputVal = parseFloat(state.display) || 0;
  if (state.accumulator === null) {
    return {
      display: String(inputVal),
      accumulator: inputVal,
      pendingOp: op,
      waitingNextOperand: true,
    };
  }
  if (state.pendingOp && !state.waitingNextOperand) {
    const result = applyBinaryOp(state.accumulator, inputVal, state.pendingOp);
    return {
      display: String(result),
      accumulator: result,
      pendingOp: op,
      waitingNextOperand: true,
    };
  }
  return {
    ...state,
    pendingOp: op,
    waitingNextOperand: true,
  };
}

export function calcEvaluate(state: CalcState): CalcState {
  const inputVal = parseFloat(state.display) || 0;
  if (state.accumulator !== null && state.pendingOp) {
    const result = applyBinaryOp(state.accumulator, inputVal, state.pendingOp);
    return {
      display: String(result),
      accumulator: null,
      pendingOp: null,
      waitingNextOperand: true,
    };
  }
  return {
    display: String(round2(inputVal)),
    accumulator: null,
    pendingOp: null,
    waitingNextOperand: false,
  };
}
