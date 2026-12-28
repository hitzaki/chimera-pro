import {expect,test} from "bun:test";
import {parseLocalCatalog} from "../src/song/localScores.ts";
const entry={id:"local-sample",name:"本地片段",path:"/shows/local-scores/sample.json",draft:true,menu:true,source:"用户本地素材"};
const catalog=(items:unknown[])=>JSON.stringify({format:"chimera-local-scores",version:1,items});
test("optional local catalog validates menu entries without embedding a score",()=>{
  expect(parseLocalCatalog(catalog([entry]))).toEqual([entry]);
  expect(parseLocalCatalog(catalog([]))).toEqual([]);
});
test("local menu cannot load external or traversing paths, duplicate ids or invalid metadata",()=>{
  for(const path of ["https://example.com/song.json","/shows/local-scores/../secret.json","/shows/local-scores/nested/song.json","/shows/local-scores/a.json?x=1"])
    expect(()=>parseLocalCatalog(catalog([{...entry,path}]))).toThrow();
  expect(()=>parseLocalCatalog(catalog([entry,entry]))).toThrow();
  expect(()=>parseLocalCatalog(catalog([{...entry,menu:"true"}]))).toThrow();
});
