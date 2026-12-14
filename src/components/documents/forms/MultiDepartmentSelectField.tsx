
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  FormControl,
  FormDescription,
  FormItem,
  FormLabel,
  FormMessage
} from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ControllerRenderProps, FieldValues } from 'react-hook-form';
import { Department } from '@/types';
import { Check, ChevronsUpDown, Lock, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import { getOrganizationSettings } from '@/services/organizationSettingsService';
import { extractDeptMeta, isBureauDirecteurDepartment } from '@/utils/departmentScope';

interface MultiDepartmentSelectFieldProps<TFieldValues extends FieldValues = FieldValues> {
  field: ControllerRenderProps<TFieldValues>;
  label: string;
  description?: string;
  departments: Department[];
  placeholder: string;
}

const MultiDepartmentSelectField: React.FC<MultiDepartmentSelectFieldProps> = ({
  field,
  label,
  description,
  departments,
  placeholder
}) => {
  const [open, setOpen] = React.useState(false);
  const { t } = useLanguage();
  const { dir } = useDirection();

  const { data: orgSettings } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
    staleTime: 5 * 60 * 1000,
  });

  const bureauDirecteurDeptId = extractDeptMeta(orgSettings?.bureauDirecteurDepartmentId).id;
  
  // Filter only active departments
  const activeDepartments = departments.filter(dept => dept.isActive !== false);
  
  // Get selected departments
  const selectedDepartmentIds = field.value || [];
  const selectedDepartments = activeDepartments.filter(dept => 
    selectedDepartmentIds.includes(dept._id)
  );
  const hasDirectorSelected = selectedDepartments.some(dept =>
    isBureauDirecteurDepartment(dept, bureauDirecteurDeptId)
  );

  const handleSelect = (departmentId: string) => {
    const currentIds = field.value || [];
    let newIds;
    
    if (currentIds.includes(departmentId)) {
      // Remove department if already selected
      newIds = currentIds.filter((id: string) => id !== departmentId);
    } else {
      // Add department if not selected
      newIds = [...currentIds, departmentId];
    }
    
    field.onChange(newIds);
  };

  const handleRemove = (departmentId: string) => {
    const currentIds = field.value || [];
    const newIds = currentIds.filter((id: string) => id !== departmentId);
    field.onChange(newIds);
  };

  const selectAllDepartments = () => {
    const allIds = activeDepartments.map(dept => dept._id);
    field.onChange(allIds);
  };

  const clearAll = () => {
    field.onChange([]);
  };

  return (
    <FormItem>
      <FormLabel>{label}</FormLabel>
      
      {/* Selected departments display */}
      {selectedDepartments.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {selectedDepartments.map(dept => {
            const isDirector = isBureauDirecteurDepartment(dept, bureauDirecteurDeptId);
            return (
              <Badge 
                key={dept._id} 
                variant="secondary" 
                className={cn(
                  "flex items-center gap-1.5 ps-2",
                  isDirector && "bg-amber-100/90 text-amber-950 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800"
                )}
              >
                {isDirector && <Lock className="h-3 w-3 shrink-0 text-amber-700 dark:text-amber-300" />}
                <span>{dept.name}</span>
                {isDirector && (
                  <span className="text-[10px] font-bold opacity-80">
                    ({t('documents.multiSelect.confidentialBadge')})
                  </span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-4 w-4 p-0 hover:bg-destructive hover:text-destructive-foreground"
                  onClick={() => handleRemove(dept._id)}
                >
                  <X className="h-3 w-3" />
                </Button>
              </Badge>
            );
          })}
        </div>
      )}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <FormControl>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className="w-full justify-between"
            >
              {selectedDepartments.length === 0 
                ? placeholder 
                : t('documents.multiSelect.selectedCount', { count: selectedDepartments.length })
              }
              <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </FormControl>
        </PopoverTrigger>
        <PopoverContent className="w-full p-0" dir={dir}>
          <Command>
            <CommandInput placeholder={t('documents.multiSelect.searchPlaceholder')} />
            <CommandList>
              <CommandEmpty>{t('documents.multiSelect.empty')}</CommandEmpty>
              <CommandGroup>
                {/* Select All / Clear All buttons */}
                <div className="flex gap-2 p-2 border-b">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={selectAllDepartments}
                    className="flex-1"
                  >
                    {t('documents.multiSelect.selectAll')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearAll}
                    className="flex-1"
                  >
                    {t('documents.multiSelect.clearAll')}
                  </Button>
                </div>
                
                {activeDepartments.map(dept => {
                  const isSelected = selectedDepartmentIds.includes(dept._id);
                  const isDirector = isBureauDirecteurDepartment(dept, bureauDirecteurDeptId);
                  return (
                    <CommandItem
                      key={dept._id}
                      value={dept.name}
                      onSelect={() => handleSelect(dept._id)}
                      className="flex items-center justify-between cursor-pointer"
                    >
                      <div className="flex flex-col">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">{dept.name}</span>
                          {isDirector && (
                            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300/80 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800">
                              <Lock className="h-3 w-3" />
                              {t('documents.multiSelect.confidentialBadge')}
                            </span>
                          )}
                        </div>
                        {dept.description && (
                          <span className="text-xs text-muted-foreground">
                            {dept.description}
                          </span>
                        )}
                      </div>
                      <Check
                        className={cn(
                          "h-4 w-4",
                          isSelected ? "opacity-100" : "opacity-0"
                        )}
                      />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {hasDirectorSelected && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-50/90 dark:bg-amber-950/40 dark:border-amber-800/80 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
          <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>{t('documents.multiSelect.directorConfidentialNotice')}</span>
        </div>
      )}
      
      {description && <FormDescription>{description}</FormDescription>}
      <FormMessage />
    </FormItem>
  );
};

export default MultiDepartmentSelectField;
