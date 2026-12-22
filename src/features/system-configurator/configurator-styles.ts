/**
 * Scoped layout styles for the System Configurator React component.
 * Colors come from the host app CSS variables so light/dark themes stay in sync;
 * all controls themselves are shadcn/ui components.
 */
export const configuratorStyles = `
@font-face{font-family:Montserrat;font-weight:100 900;font-display:swap;src:url(/brand/montserrat.woff2) format("woff2")}
@font-face{font-family:Roboto;font-weight:100 900;font-display:swap;src:url(/brand/roboto.woff2) format("woff2")}

.system-configurator{height:100%;min-height:0;margin:0;background:var(--background);color:var(--foreground);font:14px/1.4 Roboto,Inter,system-ui,sans-serif;display:flex;flex-direction:column;overflow:hidden}
.system-configurator *{box-sizing:border-box}
.system-configurator header{height:46px;flex:none;display:flex;align-items:center;gap:22px;padding:0 14px;border-bottom:1px solid var(--border);background:var(--surface-soft)}
.system-configurator header [data-slot=trigger]{max-width:240px;height:34px;min-height:34px}
.system-configurator .system-configurator-header-actions{display:flex;align-items:center;gap:8px;min-width:0;flex:1}
.system-configurator .system-configurator-config-picker{display:flex;align-items:center;gap:6px;white-space:nowrap}
.system-configurator .system-configurator-config-picker label{font-weight:600;font-size:13px}
.system-configurator .system-configurator-config-picker [data-slot=trigger]{max-width:200px;height:34px;min-height:34px}
.system-configurator .spacer{flex:1}
.system-configurator main{flex:1;display:grid;grid-template-columns:400px minmax(0,1fr) 390px;min-height:0}
.system-configurator #config,.system-configurator #side{overflow:auto;background:var(--background);padding:6px 16px 48px}
.system-configurator #config{border-right:1px solid var(--border)}
.system-configurator #side{border-left:1px solid var(--border)}
.system-configurator ::-webkit-scrollbar{width:9px;height:9px}
.system-configurator ::-webkit-scrollbar-thumb{background:var(--control);border-radius:6px}
.system-configurator .system-configurator-error{padding:10px 14px;color:var(--danger-foreground,var(--destructive));background:var(--destructive,/10%);border-bottom:1px solid var(--destructive)}

/* Form fields */
.system-configurator .system-configurator-field{margin:12px 0}
.system-configurator .system-configurator-field>label,.system-configurator .rowl>label{display:block;font-weight:600;font-size:15px;margin-bottom:7px}
.system-configurator .rowl{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px}
.system-configurator .rowl>label{margin:0}
.system-configurator .nb{display:flex;align-items:center;gap:8px;border:1px solid var(--border);border-radius:6px;background:var(--background);padding:0 10px;height:42px;min-width:136px;justify-content:flex-end}
.system-configurator .nb input[data-slot=input]{width:70px;border:0;box-shadow:none;text-align:right;font-weight:700;font-size:16px;background:transparent}
.system-configurator .nb span{color:var(--muted-foreground);font-size:13px}
.system-configurator .hint{color:var(--muted-foreground);font-size:12px;margin-top:6px;min-height:0}
.system-configurator .hint:empty{display:none}
.system-configurator .system-configurator-invalid{color:var(--destructive);font-size:11px}
.system-configurator .system-configurator-seg{display:flex;gap:6px;flex-wrap:wrap}
.system-configurator .system-configurator-custom{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.system-configurator .system-configurator-custom-value{display:flex;align-items:center;gap:8px;margin-top:8px}.system-configurator .system-configurator-custom-value input{flex:1;min-width:0}.system-configurator .system-configurator-custom-value span{font-size:12px;color:var(--muted-foreground)}
.system-configurator .system-configurator-custom label{font-size:11px;color:var(--muted-foreground)}
.system-configurator .system-configurator-field [data-slot=input]{height:36px}

/* Groups */
.system-configurator details.grp{border-bottom:1px solid var(--border)}
.system-configurator details.grp>summary{list-style:none;cursor:pointer;font:600 12px Montserrat,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--heading,var(--primary));padding:18px 0 8px;display:flex;justify-content:space-between}
.system-configurator details.grp>summary::-webkit-details-marker{display:none}
.system-configurator details.grp>summary::after{content:"–";color:var(--muted-foreground)}
.system-configurator details.grp:not([open])>summary::after{content:"+"}
.system-configurator .gb{padding-bottom:12px}

/* SKUs */
.system-configurator .skus{border:1px solid var(--border);border-radius:6px;background:var(--surface-soft);max-height:236px;overflow:auto}
.system-configurator .sku{display:grid;grid-template-columns:20px 1fr;gap:8px;padding:9px 11px;border-bottom:1px solid var(--border);cursor:pointer}
.system-configurator .sku:last-child{border:0}
.system-configurator .sku:hover{background:var(--surface-hover,var(--surface-soft))}
.system-configurator .sku b{font-weight:600}
.system-configurator .sku small{display:block;color:var(--muted-foreground);font-size:12px}
.system-configurator .skusum{margin-top:8px;color:var(--muted-foreground);font-size:13px}
.system-configurator .skusum b{color:var(--foreground)}
.system-configurator .addsku{display:none;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:8px}
.system-configurator .addsku.open{display:grid}
.system-configurator .addsku [data-slot=input]{width:100%;height:34px;padding:0 6px;font-size:13px}
.system-configurator .btnrow{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}

/* Tables */
.system-configurator .lv,.system-configurator .bom{width:100%;border-collapse:collapse;font-size:13px}
.system-configurator .lv{min-width:0;width:100%;font-size:12.5px}
.system-configurator .lv [data-slot=table-head]{padding:2px 3px 4px;white-space:nowrap}
.system-configurator .lv [data-slot=table-cell]{padding:3px 3px;white-space:nowrap}
.system-configurator .lv [data-slot=table-cell]:first-child{width:1%;font-weight:600}
.system-configurator .lv [data-slot=button]{height:30px;padding:0 8px;font-size:12px;max-width:100%}
html .system-configurator [data-slot=table-container]{max-width:100%;overflow-x:scroll;padding-bottom:4px;scrollbar-width:auto!important;scrollbar-color:#8b98a5 rgba(140,150,160,.3)!important}
html .system-configurator [data-slot=table-container]::-webkit-scrollbar{height:12px!important;display:block}
html .system-configurator [data-slot=table-container]::-webkit-scrollbar-track{background:rgba(140,150,160,.3)!important;border-radius:6px}
html .system-configurator [data-slot=table-container]::-webkit-scrollbar-thumb{background:#8b98a5!important;border-radius:6px;border:2px solid transparent;background-clip:padding-box}
.system-configurator [data-slot=table-head]{font:600 10.5px Montserrat;letter-spacing:.08em;text-transform:uppercase;color:var(--muted-foreground);text-align:left;padding:4px 4px 6px;height:auto}
.system-configurator [data-slot=table-cell]{padding:4px;border-top:1px solid var(--border);vertical-align:middle}
.system-configurator .lv [data-slot=input]{height:30px;width:54px;padding:0 6px;font-size:12.5px;text-align:right}
.system-configurator .lv [data-slot=trigger]{height:30px;font-size:12px;min-height:30px;min-width:0;width:100%;padding:0 6px;gap:4px}
.system-configurator .chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.system-configurator .chip{min-width:40px;height:34px}

/* Stage */
.system-configurator #stage{position:relative;min-width:0;min-height:0;background:var(--frame)}
.system-configurator #viewport{position:absolute;inset:0}
.system-configurator #viewport canvas{display:block;width:100%;height:100%}
.system-configurator #overlay{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.system-configurator .lbl{position:absolute;left:0;top:0;transform:translate(-50%,-50%);white-space:nowrap;font:600 12px Roboto;padding:2px 7px;border-radius:4px;pointer-events:none;background:color-mix(in srgb,var(--frame) 90%,transparent);color:var(--heading,var(--primary));border:1px solid var(--border)}
.system-configurator .lbl.meas{color:var(--heading,var(--primary));border-color:var(--control)}
.system-configurator .lbl.tag{font-size:11px;background:color-mix(in srgb,var(--teal) 18%,transparent);color:var(--teal-ink,var(--teal))}
:root[data-theme="dark"] .system-configurator .lbl.tag,:root[data-theme="dark"] .system-configurator .system-configurator-qty{color:var(--teal)}
.system-configurator .toolbar{position:absolute;left:14px;top:12px;right:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;pointer-events:none;z-index:2}
.system-configurator .toolbar>*{pointer-events:auto}
.system-configurator .tg{display:flex;gap:0;background:color-mix(in srgb,var(--frame) 94%,transparent);border:1px solid var(--border);border-radius:7px;overflow:hidden}
.system-configurator .tg [data-slot=button]{height:34px;border-radius:0;border-right:1px solid var(--border)}
.system-configurator .tg [data-slot=button]:last-child{border-right:0}
.system-configurator .tg [data-slot=button]:not(.bg-primary){background:transparent;color:var(--foreground)}
.system-configurator .tg [data-slot=button]:not(.bg-primary):hover{background:var(--surface-soft);color:var(--foreground)}
.system-configurator #hud{position:absolute;left:14px;bottom:12px;max-width:380px;display:flex;flex-direction:column;gap:6px;pointer-events:none;z-index:2}
.system-configurator #hud>*{pointer-events:auto}
.system-configurator .hudbox{background:color-mix(in srgb,var(--frame) 94%,transparent);border:1px solid var(--border);border-radius:7px;padding:8px 11px;font-size:13px;color:var(--muted-foreground)}
.system-configurator .hudbox b{color:var(--teal-ink,var(--primary))}
.system-configurator .mrow{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:3px 0}
.system-configurator .mrow small{display:block;font-size:11px;color:var(--muted-foreground)}
.system-configurator[data-measure="on"] #viewport canvas{cursor:crosshair}
.system-configurator .edit-card{position:absolute;z-index:6;width:250px;max-height:calc(100% - 64px);overflow:auto;display:grid;gap:9px;padding:11px;border:1px solid var(--border);border-radius:8px;background:color-mix(in srgb,var(--frame) 97%,transparent);box-shadow:0 8px 24px rgb(0 0 0 / .22);font-size:12px;color:var(--heading,var(--primary))}
.system-configurator .edit-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px}
.system-configurator .edit-card label{display:grid;gap:5px}
.system-configurator .edit-card .ui-select-trigger{width:100%;min-width:0}
.system-configurator .edit-card-row{display:flex;gap:6px;align-items:center}
.system-configurator .edit-card-row input{min-width:0;text-align:center}
.system-configurator .edit-card-actions{display:flex;flex-wrap:wrap;gap:6px}
.system-configurator .edit-card small{color:var(--muted-foreground);line-height:1.4}
.system-configurator .edit-card .system-configurator-field{margin:0}
.system-configurator .edit-card .system-configurator-field>label{font-size:12px}
.system-configurator .edit-card .hint{display:none}
.system-configurator .snapmark{position:absolute;left:0;top:0;width:13px;height:13px;pointer-events:none;z-index:2;filter:drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #000)}
.system-configurator .snapmark.k-endpoint{background:#2fbf71}
.system-configurator .snapmark.k-midpoint{width:15px;height:14px;background:#12b5cb;clip-path:polygon(50% 0,100% 100%,0 100%)}
.system-configurator .snapmark.k-edge{width:15px;height:15px;background:#e5484d;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.system-configurator .snapmark.k-center{width:11px;height:11px;background:#d946ef;transform-origin:center}
.system-configurator .lbl.meas.level{background:#2fbf71;border-color:#2fbf71;color:#06210f}
.system-configurator .snapmark.k-face{width:10px;height:10px;border-radius:50%;background:#3b82f6}
.system-configurator .snapmark.k-axis{width:11px;height:11px;border-radius:50%;background:#ffc247}
.system-configurator .snaptip{position:absolute;left:0;top:0;margin-top:44px;display:grid;gap:1px;white-space:nowrap;pointer-events:none;z-index:3;padding:5px 9px;border-radius:6px;font:12px/1.35 Roboto,sans-serif;background:color-mix(in srgb,var(--frame) 96%,transparent);border:1px solid var(--border);color:var(--heading,var(--primary));box-shadow:0 4px 14px rgb(0 0 0 / .18)}
.system-configurator .snaptip b{font-size:12px}
.system-configurator .stat{position:absolute;right:14px;bottom:12px;background:color-mix(in srgb,var(--frame) 94%,transparent);border:1px solid var(--border);border-radius:7px;padding:8px 12px;font-size:12px;color:var(--muted-foreground);pointer-events:none;z-index:2}

/* Summary + BOM */
.system-configurator .sh{font:600 12px Montserrat;letter-spacing:.14em;text-transform:uppercase;margin:22px 0 10px;color:var(--heading,var(--primary));display:flex;justify-content:space-between;align-items:center}
.system-configurator .system-configurator-info{margin:0;padding:8px 10px;border:1px dashed var(--border);border-radius:6px;font-size:13px}
.system-configurator .grp>summary [data-slot="badge"],.system-configurator .grp>summary .ui-badge{margin-left:8px;font-size:10px;vertical-align:middle;background:color-mix(in srgb,var(--teal) 18%,transparent);color:var(--teal-ink,var(--teal))}
:root[data-theme="dark"] .system-configurator .grp>summary [data-slot="badge"]{color:var(--teal)}
.system-configurator .auto-design{display:grid;gap:6px;margin:0 0 14px}
.system-configurator .auto-design-text{display:grid;gap:4px;margin-top:4px}
.system-configurator .auto-design-text textarea{width:100%;resize:vertical}
.system-configurator .auto-design small{font-size:12px;color:var(--muted-foreground)}
.system-configurator .auto-design-result{font-size:12px;line-height:1.5;border:1px solid var(--border);border-radius:7px;padding:10px 12px}
.system-configurator .auto-design-result ul{margin:2px 0 8px;padding-left:16px;list-style:disc}
.system-configurator .more>summary{cursor:pointer;font-size:12px;color:var(--muted-foreground)}
.system-configurator .more>summary.sh{color:var(--heading,var(--primary))}
@media(min-width:761px){
  .system-configurator.no-config main{grid-template-columns:minmax(0,1fr) 320px}
  .system-configurator.no-side main{grid-template-columns:340px minmax(0,1fr)}
  .system-configurator.no-config.no-side main{grid-template-columns:minmax(0,1fr)}
  .system-configurator.no-config #config,.system-configurator.no-side #side{display:none}
  .system-configurator.no-config #stage,.system-configurator.no-side #stage{grid-column:auto;grid-row:auto}
  .system-configurator.no-config #side{grid-column:auto;grid-row:auto}
}
@media(max-width:760px){.system-configurator .toolbar .panels{display:none}}
.system-configurator .kpis{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.system-configurator .kpi{border:1px solid var(--border);border-radius:6px;background:var(--surface-soft);padding:8px 11px}
.system-configurator .kpi small{display:block;color:var(--muted-foreground);font-size:11.5px}
.system-configurator .kpi b{font-size:16px}
.system-configurator .chk{display:flex;gap:9px;font-size:13px;padding:6px 0;border-bottom:1px solid var(--border)}
.system-configurator .chk i{flex:none;width:9px;height:9px;border-radius:50%;margin-top:5px;background:var(--muted-foreground)}
.system-configurator .chk i.ok{background:var(--teal)}
.system-configurator .chk i.warn{background:#e0a100}
.system-configurator .chk i.bad{background:#d64545}
.system-configurator .bom [data-slot=table-cell]{padding:6px 4px;border-top:1px solid var(--border);vertical-align:top}
.system-configurator .bom small{display:block;color:var(--muted-foreground);font-size:12px}
.system-configurator .bom .part [data-slot=table-cell]:first-child{padding-left:18px}
.system-configurator .bom .part{color:var(--muted-foreground)}
.system-configurator .bom em{font-style:normal;font-size:11px}
.system-configurator .bom-bays{display:grid;grid-template-columns:1fr 72px;gap:8px;align-items:center;font-size:12.5px;margin-top:8px}
.system-configurator .system-configurator-qty{text-align:right!important;font-weight:700;color:var(--teal-ink,var(--teal));white-space:nowrap}
.system-configurator .bom .sec [data-slot=table-cell]{border-top:0;padding-top:14px;font:600 11px Montserrat;letter-spacing:.1em;text-transform:uppercase;color:var(--muted-foreground)}
.system-configurator .note{color:var(--muted-foreground);font-size:12px;margin-top:14px;line-height:1.5}
.system-configurator .actions{display:flex;flex-wrap:wrap;gap:8px}
.system-configurator .actions [data-slot=input]{flex:1;min-width:120px;height:34px}
.system-configurator .system-configurator-preset{display:flex;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid var(--border)}

/* Mobile panes */
.system-configurator #mnav{display:none}
@media(max-width:1500px){
  .system-configurator main{grid-template-columns:300px minmax(0,1fr) 270px}
  .system-configurator .toolbar{left:8px;right:8px;top:8px;gap:4px}
  .system-configurator .tg [data-slot=button]{height:28px;padding:0 8px;font-size:12px}
}
@media(max-width:1100px) and (min-width:761px){
  .system-configurator main{grid-template-columns:320px minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,38%)}
  .system-configurator #config{grid-column:1;grid-row:1/3}
  .system-configurator #stage{grid-column:2;grid-row:1}
  .system-configurator #side{grid-column:2;grid-row:2;border-left:0;border-top:1px solid var(--border)}
}
@media(max-width:760px){
  .system-configurator main{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
  .system-configurator #config,.system-configurator #stage,.system-configurator #side{display:none;grid-column:1;grid-row:1;border:0;padding-left:16px;padding-right:16px}
  .system-configurator.pane-config #config{display:block}
  .system-configurator.pane-stage #stage{display:block;padding:0}
  .system-configurator.pane-side #side{display:block}
  .system-configurator #config,.system-configurator #side{padding-bottom:84px}
  .system-configurator #mnav{display:flex;flex:none;border-top:1px solid var(--border);background:var(--surface-soft)}
  .system-configurator #mnav [data-slot=button]{flex:1;height:52px;border-radius:0;border:0;border-top:3px solid transparent}
  .system-configurator .toolbar{left:8px;right:8px;top:8px}
  .system-configurator #hud{left:8px;bottom:8px;max-width:calc(100% - 16px)}
  .system-configurator .stat{display:none}
}
@media(max-width:520px){.system-configurator .system-configurator-custom{grid-template-columns:1fr 1fr}}

#stage.split #viewport,#stage.split #overlay{left:42%}
#stage.split .edit-card{margin-left:42%}
.bay-2d{position:absolute;left:0;top:48px;bottom:28px;width:42%;height:calc(100% - 76px);border-right:1px solid var(--border);fill:var(--heading,var(--primary))}
.bay-2d-floor{stroke:var(--muted-foreground);stroke-width:1}
.bay-2d-zone{fill:transparent}
.bay-2d-level{cursor:pointer}
.bay-2d-level:hover .bay-2d-zone,.bay-2d-level.on .bay-2d-zone{fill:color-mix(in srgb,#12d6c5 18%,transparent)}
.bay-2d-load{fill:#c9a36d;stroke:#7a5b34;stroke-width:.4}
.bay-2d-beam{fill:#e8742c}
.bay-2d-post{fill:#2c5f8a;cursor:pointer}
.bay-2d-post.on{fill:#12d6c5}
.bay-2d-footprint{fill:color-mix(in srgb,#e8742c 14%,transparent);stroke:#e8742c;stroke-width:.6}
.bay-menu{position:fixed;z-index:80;width:230px;max-height:calc(100vh - 16px);overflow:auto;padding:6px;border:1px solid var(--border);border-radius:8px;background:var(--background);color:var(--foreground);box-shadow:0 10px 30px rgb(0 0 0 / .22);font-size:13px}
.system-configurator .bay-menu header{height:auto;gap:0;background:none;display:flex;flex-direction:column;padding:4px 8px 8px;border-bottom:1px solid var(--border)}
.system-configurator .bay-menu header span,.bay-menu p,.bay-menu label span{font-size:11px;color:var(--muted-foreground)}
.bay-menu p{margin:8px 8px 4px}
.bay-menu label{display:grid;gap:4px;padding:6px 8px}
.bay-menu select{width:100%;padding:4px 6px;border:1px solid var(--border);border-radius:4px;background:var(--background);color:inherit}
.bay-menu button{display:flex;align-items:center;width:100%;padding:6px 8px;border:0;border-radius:4px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}
.bay-menu button:hover:not(:disabled),.bay-menu button[aria-checked="true"]{background:color-mix(in srgb,#12d6c5 18%,transparent)}
.bay-menu button:disabled{opacity:.45;cursor:default}
.bay-menu kbd{margin-left:auto;font-size:11px;color:var(--muted-foreground)}
.bay-menu hr{border:0;border-top:1px solid var(--border);margin:6px 0}
.bay-menu .danger{color:#a33434}
`;
