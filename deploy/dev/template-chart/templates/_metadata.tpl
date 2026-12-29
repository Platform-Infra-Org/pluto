{{/*
The Metadata page shared by machine templates: the same one linux-array and
linux-machine-demo show.
*/}}
{{- define "softwareTemplates.metadata" -}}
- title: Metadata
  required: [project, space, network, region, island, environment]
  properties:
    project:
      type: string
      title: Groups
      ui:field: MyGroupsPicker
      ui:options: { title: Groups }
    space:
      type: string
      title: Space
      ui:field: DynamicSelect
      ui:options:
        {
          pluginPath: config/coordinates/tree,
          treePath: coordinates,
          intervalMs: 30000,
        }
    network:
      type: string
      title: Network
      ui:field: DynamicSelect
      ui:options:
        {
          pluginPath: config/coordinates/tree,
          treePath: coordinates,
          intervalMs: 30000,
          dependsOn: [space],
        }
    region:
      type: string
      title: Region
      ui:field: DynamicSelect
      ui:options:
        {
          pluginPath: config/coordinates/tree,
          treePath: coordinates,
          intervalMs: 30000,
          dependsOn: [space, network],
        }
    island:
      type: string
      title: Island
      ui:field: DynamicSelect
      ui:options:
        {
          pluginPath: config/coordinates/tree,
          treePath: coordinates,
          intervalMs: 30000,
          dependsOn: [space, network, region],
        }
    environment:
      type: string
      title: Environment
      ui:field: DynamicSelect
      ui:options:
        {
          pluginPath: config/coordinates/tree,
          treePath: coordinates,
          intervalMs: 30000,
          dependsOn: [space, network, region, island],
        }
{{- end }}
