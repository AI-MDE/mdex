// This application's own pages (over the profiles the framework makes), each a page JSON as any other: checked by the
// page check, drawn by the framework, designed and saved by the designer. They show the extension points at work:
//   Work board     the extended Filter panel (quick search, status chips, More) over a Kanban of work items; a chart by type
//   Staffing       the assignment requests as a Kanban (their approval steps) and on a Gantt chart (drag to change dates)
//   Project plan   projects and who is on them, on Gantt charts; allocation by employee, as a chart (bar or pie)

const op = (entity: string, operation: string) => `${entity}.${operation === "list" ? "read-list" : operation === "get" ? "read-one" : operation}`;
const field = (f: string, title: string, edit = false) => ({ field: f, property: f, title, ...(edit ? { edit: true } : {}) });
const noBar = { resize: false, controls: { bar: false } };

const workBoard = {
  title: "Work board",
  context: { workItem: { entity: "WorkItem", from: "WorkItem", key: "id" } },
  lookups: { WorkItemType: { from: "WorkItemType", value: "code", label: "title" } },
  panels: {
    "work-filter": {
      type: "Filter", entity: "WorkItem", title: "Filter",
      search: ["title", "description", "originalText"],
      filters: [{ field: "status", property: "status", title: "Status", chips: true }, { field: "type", property: "type", title: "Type" }],
      more: true,
    },
    "work-board": {
      type: "Board", entity: "WorkItem", from: "WorkItem", title: "Work items", lane: "status",
      select: [field("title", "Title"), field("status", "Status"), field("type", "Type"), field("origin", "Origin")],
      operations: [op("WorkItem", "list"), op("WorkItem", "complete"), op("WorkItem", "cancel"), op("WorkItem", "reopen")],
      chooses: "workItem",
    },
    "work-chart": {
      type: "Chart", entity: "WorkItem", from: "WorkItem", title: "Work items by type", by: "type", display: "pie",
      operations: [op("WorkItem", "list")],
    },
    "work-detail": {
      type: "Detail", entity: "WorkItem", from: "WorkItem", title: "Work item", where: { id: "{workItem}" },
      select: [field("title", "Title", true), field("description", "Description", true), field("status", "Status"), field("type", "Type"), field("origin", "Origin"), field("createdAt", "Created")],
      operations: [op("WorkItem", "get"), op("WorkItem", "update"), op("WorkItem", "complete"), op("WorkItem", "cancel"), op("WorkItem", "reopen")],
      update: op("WorkItem", "update"),
    },
  },
  layout: { id: "root", group: { orientation: "vertical", sizes: ["auto", "auto"], cells: [
    { id: "work-filter", panel: "work-filter", ...noBar },
    { id: "work-main", group: { orientation: "horizontal", sizes: [65, 35], cells: [
      { id: "work-board", panel: "work-board" },
      { id: "work-side", group: { orientation: "vertical", sizes: ["auto", "auto"], cells: [{ id: "work-detail", panel: "work-detail" }, { id: "work-chart", panel: "work-chart" }] } },
    ] } },
  ] } },
};

const request = "AssignmentRequest";
const staffing = {
  title: "Staffing",
  context: { request: { entity: request, from: request, key: "id" } },
  lookups: { Employee: { from: "Employee", value: "id", label: "fullName" }, Project: { from: "Project", value: "id", label: "name" } },
  panels: {
    "staffing-filter": {
      type: "Filter", entity: request, title: "Filter",
      search: ["responsibility"],
      filters: [{ field: "status", property: "status", title: "Status", chips: true }, { field: "project", property: "project", title: "Project" }],
      more: true,
    },
    "staffing-board": {
      type: "Board", entity: request, from: request, title: "Requests by step", lane: "status",
      select: [field("responsibility", "Responsibility"), field("status", "Status"), field("employee", "Employee"), field("project", "Project")],
      operations: [op(request, "list"), op(request, "updateToClientApproval"), op(request, "updateToConfirmed"), op(request, "updateToRejected"), op(request, "updateToCancelled")],
      chooses: "request",
    },
    "staffing-plan": {
      type: "Gantt", entity: request, from: request, title: "Requests on the calendar", start: "startDate", end: "endDate", group: "employee",
      select: [field("responsibility", "Responsibility"), field("employee", "Employee"), field("startDate", "Start", true), field("endDate", "End", true)],
      operations: [op(request, "list"), op(request, "update")], update: op(request, "update"),
      chooses: "request",
    },
  },
  layout: { id: "root", group: { orientation: "vertical", sizes: ["auto", "auto", "auto"], cells: [
    { id: "staffing-filter", panel: "staffing-filter", ...noBar },
    { id: "staffing-board", panel: "staffing-board" },
    { id: "staffing-plan", panel: "staffing-plan" },
  ] } },
};

const projectPlan = {
  title: "Project plan",
  context: {},
  lookups: { Client: { from: "Client", value: "id", label: "name" }, Project: { from: "Project", value: "id", label: "name" }, Employee: { from: "Employee", value: "id", label: "fullName" } },
  panels: {
    "plan-filter": {
      type: "Filter", entity: "Project", title: "Filter", search: ["name", "description"],
      filters: [{ field: "deliversWorkFor", property: "deliversWorkFor", title: "Client" }],
      applies: ["plan-projects"],
    },
    "plan-projects": {
      type: "Gantt", entity: "Project", from: "Project", title: "Projects", start: "startDate", end: "endDate", group: "deliversWorkFor",
      select: [field("name", "Project"), field("deliversWorkFor", "Client"), field("startDate", "Start"), field("endDate", "End")],
      operations: [op("Project", "list")],
    },
    "plan-load": {
      type: "Chart", entity: "ProjectAssignment", from: "ProjectAssignment", title: "Allocation by employee", by: "assigns", value: "allocationPercent",
      operations: [op("ProjectAssignment", "list")],
    },
    "plan-people": {
      type: "Gantt", entity: "ProjectAssignment", from: "ProjectAssignment", title: "Who is on them", start: "startDate", end: "endDate", group: "belongsTo",
      select: [field("assigns", "Employee"), field("responsibility", "Responsibility"), field("belongsTo", "Project"), field("startDate", "Start"), field("endDate", "End")],
      operations: [op("ProjectAssignment", "list")],
    },
  },
  layout: { id: "root", group: { orientation: "vertical", sizes: ["auto", "auto", "auto", "auto"], cells: [
    { id: "plan-filter", panel: "plan-filter", ...noBar },
    { id: "plan-projects", panel: "plan-projects" },
    { id: "plan-people", panel: "plan-people" },
    { id: "plan-load", panel: "plan-load" },
  ] } },
};

export const pages = { "work-board": workBoard, staffing, "project-plan": projectPlan };
