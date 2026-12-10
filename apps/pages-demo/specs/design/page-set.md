# HR-Prototype page set

The pages, each designed in its capability's `design.json` (route, kind, roles, fields, actions, links).

| Page | Route | Kind | Roles | Capability |
|---|---|---|---|---|
| <a id="hr-dashboard"></a>HR dashboard | /hr | dashboard | HR Administrator | employee-records |
| <a id="employees"></a>Employees | /employees | list | HR Administrator, People Manager, Project Coordinator | employee-records |
| <a id="new-employee"></a>New employee | /employees/new | form | HR Administrator | employee-records |
| <a id="employee"></a>Employee | /employees/:id | detail | HR Administrator, People Manager, Project Coordinator | employee-records |
| <a id="manager-dashboard"></a>Manager dashboard | /manager | dashboard | People Manager | performance-management |
| <a id="reviews"></a>Performance reviews | /reviews | list | People Manager | performance-management |
| <a id="new-review"></a>Record performance discussion | /reviews/new | form | People Manager | performance-management |
| <a id="coordinator-dashboard"></a>Coordinator dashboard | /coordinator | dashboard | Project Coordinator | project-assignments |
| <a id="clients"></a>Clients | /clients | list | Project Coordinator | project-assignments |
| <a id="projects"></a>Projects | /projects | list | Project Coordinator | project-assignments |
| <a id="new-project"></a>New project | /projects/new | form | Project Coordinator | project-assignments |
| <a id="project"></a>Project | /projects/:id | detail | Project Coordinator | project-assignments |
| <a id="requests"></a>Assignment requests | /requests | list | Project Coordinator, Employee, People Manager, Client Approver | project-assignments |
| <a id="new-request"></a>New assignment request | /requests/new | wizard | Project Coordinator | project-assignments |
| <a id="request"></a>Assignment request | /requests/:id | detail | Project Coordinator, Employee, People Manager, Client Approver | project-assignments |
| <a id="cases"></a>Cases | /cases | list | HR Administrator, People Manager, Project Coordinator | ad-hoc-work |
| <a id="case"></a>Case | /cases/:id | detail | HR Administrator, People Manager, Project Coordinator | ad-hoc-work |
