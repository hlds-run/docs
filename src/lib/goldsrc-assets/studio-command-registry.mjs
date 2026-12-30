// One action descriptor feeds command search, workspace actions and menus.
// UI adapters supply real editor methods instead of synthetic DOM clicks.
export function fromContextGroups(groups, dispatch, prefix='editor') {
  return groups.flatMap(group => group.items.map(item => ({
    id: prefix + ':' + item.id, label:item.label, group:group.label,
    icon:item.icon, shortcut:item.shortcut, checked:item.checked,
    disabled:Boolean(item.disabled), reason:item.disabled ? item.reason || 'Not available for the current asset or mode.' : '',
    run:()=>dispatch(item.id),
  })));
}
export function searchStudioCommands(commands, query='') {
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter(command=>words.every(word=>
    [command.label,command.group,command.shortcut,command.keywords].filter(Boolean).join(' ').toLowerCase().includes(word)));
}
export function executeStudioCommand(command,event) {
  if(!command || command.disabled || typeof command.run!=='function')return false;
  command.run(event);
  return true;
}
