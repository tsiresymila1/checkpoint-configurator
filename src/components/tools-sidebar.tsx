import {Boxes, CircleHelp, FolderOpen, PanelLeftClose, PanelLeftOpen, Settings2, Warehouse, X} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Dialog, DialogContent, DialogTitle} from '@/components/ui/dialog'
import {Tooltip, TooltipContent, TooltipProvider, TooltipTrigger} from '@/components/ui/tooltip'

type Props = {
  collapsed: boolean
  mobileOpen: boolean
  palletSelected: boolean
  onPallet: () => void
  documentsSelected: boolean
  onToggle: () => void
  onMobileOpenChange: (open: boolean) => void
  onConfigurator: () => void
  onDocuments: () => void
  onSettings: () => void
  onHelp: () => void
}

export default function ToolsSidebar(props: Props) {
  function content(compact: boolean, mobile = false) {
    const select = (action: () => void) => {action(); props.onMobileOpenChange(false)}
    const item = (label: string, icon: React.ReactNode, action: () => void, active = false) => (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" className={`tool-nav-item ${active?'is-active':''}`} aria-label={label} aria-current={active?'page':undefined} onClick={()=>select(action)}>
            {icon}<span className="tool-nav-label">{label}</span>
          </Button>
        </TooltipTrigger>
        {compact&&<TooltipContent side="right" sideOffset={10}>{label}</TooltipContent>}
      </Tooltip>
    )
    return <TooltipProvider delayDuration={200}>
      <div className="tools-sidebar-heading"><span className="tool-nav-label">Tools</span>
        <Button variant="ghost" size="icon" className="sidebar-toggle" aria-label={mobile?'Close tools navigation':compact?'Expand tools sidebar':'Collapse tools sidebar'} aria-expanded={!compact} onClick={mobile?()=>props.onMobileOpenChange(false):props.onToggle}>
          {mobile?<X size={18}/>:compact?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}
        </Button>
      </div>
      <nav aria-label="Tools">
        {item('Configurator',<Warehouse size={19}/>,props.onConfigurator,!props.documentsSelected&&!props.palletSelected)}
        {item('Pallet calculator',<Boxes size={19}/>,props.onPallet,props.palletSelected)}
      </nav>
      <nav className="tool-project-nav" aria-label="Current project">
        {!compact&&<div className="tool-nav-caption">Project</div>}
        {item('Documents',<FolderOpen size={18}/>,props.onDocuments,props.documentsSelected)}
      </nav>
      <nav className="tool-utilities" aria-label="Workspace utilities">
        {item('Settings',<Settings2 size={18}/>,props.onSettings)}
        {item('Help',<CircleHelp size={18}/>,props.onHelp)}
      </nav>
    </TooltipProvider>
  }
  return <>
    <aside className={`tools-sidebar ${props.collapsed?'is-collapsed':''}`} aria-label="Application sidebar">{content(props.collapsed)}</aside>
    <Dialog open={props.mobileOpen} onOpenChange={props.onMobileOpenChange}>
      <DialogContent className="tools-mobile-drawer" showCloseButton={false} aria-describedby={undefined}>
        <DialogTitle className="sr-only">Tools navigation</DialogTitle>
        {content(false,true)}
      </DialogContent>
    </Dialog>
  </>
}
