import {test,expect} from "bun:test";
import {wasmModule} from "./harness.ts";
import {defaultRegister,emptySinging} from "../src/wasm/singing.ts";
import type {ToWorklet,FromWorklet} from "../src/worklet/protocol.ts";

test("worklet registration follows audio time and stop cancels pending events",async()=>{
  let Processor:any;
  const scope=globalThis as any;
  const saved=[scope.AudioWorkletProcessor,scope.sampleRate,scope.registerProcessor];
  scope.sampleRate=48000;
  scope.AudioWorkletProcessor=class {port={onmessage:null,postMessage:(_m:unknown)=>{}};};
  scope.registerProcessor=(_name:string,ctor:unknown)=>{Processor=ctor;};
  try {
    // Distinct module identity: other suites load the worklet with their own global shim.
    // @ts-expect-error Bun supports module query strings for isolated worklet registration.
    await import("../src/worklet/processor.ts?register-timeline");
    const processor=new Processor({processorOptions:{module:wasmModule}});
    const messages:FromWorklet[]=[];
    processor.port.postMessage=(m:FromWorklet)=>messages.push(m);
    const send=(m:ToWorklet)=>processor.port.onmessage({data:m});
    const base={...defaultRegister(),physical:true};
    send({type:"singing",controls:{...emptySinging(),enabled:true}});
    send({type:"register",controls:base});
    send({type:"schedule",gestures:[],segments:[],end:0.2,id:7,replace:true,lead:0,
      registerEvents:[{at:0.02,controls:{...base,style:1}},{at:0.10,controls:{...base,style:2}},{at:0.2,controls:base}]});
    const telemetry=()=>messages.filter(m=>m.type==="telemetry").at(-1) as any;
    const render=(n:number)=>{for(let i=0;i<n;i++)processor.process([],[[new Float32Array(128)]]);};
    render(24);expect(telemetry().register.style).toBe(1);
    render(24);expect(telemetry().register.style).toBe(2);
    render(48);expect(telemetry().register.style).toBe(0);
    expect(messages.some(m=>m.type==="error")).toBe(false);
    const clock=telemetry().t.clock;
    send({type:"schedule",gestures:[],segments:[],end:0.5,id:8,replace:true,lead:0,
      registerEvents:[{at:0.02,controls:{...base,style:3}},{at:0.15,controls:{...base,style:4}}]});
    render(24);expect(telemetry().register.style).toBe(3);
    send({type:"stopSpeech"});render(96);
    expect(telemetry().register.style).toBe(0);
    expect(telemetry().t.clock).toBeGreaterThan(clock);
    send({type:"schedule",gestures:[],segments:[],end:0.5,id:9,replace:true,lead:0,
      registerEvents:[{at:0.02,controls:{...base,style:3}},{at:0.15,controls:{...base,style:4}}]});
    render(24);expect(telemetry().register.style).toBe(3);
    send({type:"body",body:{female:1,child:0}});render(96);
    expect(telemetry().register.physical).toBe(false);
    expect(telemetry().register.style).toBe(0);
  } finally {
    [scope.AudioWorkletProcessor,scope.sampleRate,scope.registerProcessor]=saved;
  }
});
