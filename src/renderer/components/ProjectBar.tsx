import { useAppStore } from '../store/app-store';
import '../lib/electron-api';

export default function ProjectBar() {
  const projectName = useAppStore((s) => s.projectName);
  const isDirty = useAppStore((s) => s.isDirty);
  const resetProject = useAppStore((s) => s.resetProject);
  const setProjectPath = useAppStore((s) => s.setProjectPath);
  const loadProject = useAppStore((s) => s.loadProject);
  const getProjectData = useAppStore((s) => s.getProjectData);

  const handleNew = () => {
    resetProject();
  };

  const handleOpen = async () => {
    try {
      const result = await window.electronAPI.project.load();
      loadProject(result.data, result.path);
    } catch {
      // User canceled
    }
  };

  const handleSave = async () => {
    try {
      const data = getProjectData();
      const path = await window.electronAPI.project.save(data);
      setProjectPath(path);
    } catch {
      // User canceled save-as
    }
  };

  const handleSaveAs = async () => {
    try {
      const data = getProjectData();
      const path = await window.electronAPI.project.saveAs(data);
      setProjectPath(path);
    } catch {
      // User canceled
    }
  };

  return (
    <div className="toolbar-section">
      <span className="label" style={{ marginRight: 4 }}>
        {projectName}
        {isDirty ? ' *' : ''}
      </span>
      <button className="btn btn-sm" onClick={handleNew}>
        New
      </button>
      <button className="btn btn-sm" onClick={handleOpen}>
        Open
      </button>
      <button className="btn btn-sm" onClick={handleSave}>
        Save
      </button>
      <button className="btn btn-sm" onClick={handleSaveAs}>
        Save As
      </button>
    </div>
  );
}
